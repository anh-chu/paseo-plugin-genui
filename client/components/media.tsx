import { Icon } from "@getpaseo/plugin/client/react-native";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Image as RNImage, type LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { fitView, project, tileZoom, toScreen, visibleTiles, zoomAround } from "../../shared/logic/mapMath";
import { hotspotPoints, imageRef } from "../../shared/logic/references-model";
import { asRecord, finiteNumber, list, optionalText, text, type Props } from "../../shared/logic/values";
import { useGeocodePlace, useImageSearch, useMapTileLoader } from "../loaders";
import { ErrorLine } from "../node-renderer";
import { useUiRuntime, type ImageUrl } from "../runtime";
import { LoadedImageView } from "./content";
import { ImageLightbox } from "./image-lightbox";

export function ImageSearch({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const query = text(props.query);
  const alt = optionalText(props.alt) ?? query;
  const aspect = optionalText(props.aspect) ?? "wide";
  const found = useImageSearch(query);
  const [index, setIndex] = useState(0);
  // A new query (the spec re-renders while streaming) starts at the best match.
  useEffect(() => setIndex(0), [query]);
  const height = aspect === "tall" ? 260 : aspect === "square" ? 220 : 180;

  if (!query.trim()) return <ErrorLine message="ImageSearch query is empty" />;
  if (found === null) {
    return (
      <View
        style={{
          height,
          borderRadius: 8,
          backgroundColor: theme.colors.surface2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
          Searching photo for “{query}”…
        </Text>
      </View>
    );
  }
  if (!found.ok) {
    // Graceful placeholder: say what is missing, never leak the raw transport
    // error ("the request timed out", "the server answered 429", …).
    return (
      <View
        style={{
          height,
          borderRadius: 8,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface2,
          alignItems: "center",
          justifyContent: "center",
          padding: 10,
          gap: 4,
        }}
      >
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>No photo available</Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>{alt}</Text>
      </View>
    );
  }

  // `images` is every candidate worth showing (DeepSeek returns several);
  // `image` stays the best match for older servers that send only that.
  const images = found.images.length > 0 ? found.images : [found.image];
  const shown = Math.min(index, images.length - 1);
  const current = images[shown];
  // Gallery tiles pass single:"true" — they are small, sit inside a pressable
  // that opens the lightbox, and already show several photos in the grid.
  const switchable = images.length > 1 && optionalText(props.single) !== "true";
  const move = (delta: number) => setIndex((value) => Math.max(0, Math.min(images.length - 1, value + delta)));
  const pagerButton = (glyph: string, label: string, enabled: boolean, delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!enabled}
      onPress={enabled ? () => move(delta) : undefined}
      style={{
        width: 30,
        height: 26,
        borderRadius: 6,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
        alignItems: "center",
        justifyContent: "center",
        opacity: enabled ? 1 : 0.35,
      }}
    >
      <Text style={{ color: theme.colors.foreground, fontSize: 15, lineHeight: 17 }}>{glyph}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 4 }}>
      {/* Keyed by URL: LoadedImageView keeps its previous image (and zoom) while the next loads, which would show the old photo under the new caption. */}
      <LoadedImageView key={current.url} src={current.url} alt={alt} height={height} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <ExternalLink href={current.sourceUrl}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
            {current.title}
          </Text>
        </ExternalLink>
        {current.creator || current.license ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
            · {[current.creator, current.license].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
      </View>
      {switchable ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {pagerButton("‹", "Previous photo", shown > 0, -1)}
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
            {shown + 1} / {images.length}
          </Text>
          {pagerButton("›", "Next photo", shown + 1 < images.length, 1)}
        </View>
      ) : null}
    </View>
  );
}

function GalleryLightbox({
  item,
  onClose,
}: {
  item: { src?: string; query?: string; caption: string | null };
  onClose(): void;
}) {
  const { loadImage } = useUiRuntime();
  const found = useImageSearch(item.query ?? "");
  const [loaded, setLoaded] = useState<ImageUrl | null>(null);

  useEffect(() => {
    if (item.query || !item.src || !loadImage) return;
    let live = true;
    void loadImage(item.src).then((res) => {
      if (live) setLoaded(res);
    });
    return () => {
      live = false;
    };
  }, [item.query, item.src, loadImage]);

  const result = item.query
    ? found === null
      ? null
      : found.ok
        ? { ok: true as const, url: found.image.url, width: found.image.width, height: found.image.height }
        : found
    : loaded;
  const failed = result !== null && !result.ok;
  // The tile already shows why the image failed, so a failed lookup just closes.
  useEffect(() => {
    if (failed) onClose();
  }, [failed, onClose]);

  if (result === null || !result.ok) return null;
  return (
    <ImageLightbox
      // Every bit of viewer state (size, zoom, pan, drag) belongs to one image: a new URL starts fresh.
      key={result.url}
      uri={result.url}
      width={result.width}
      height={result.height}
      title={item.caption ?? item.query ?? item.src ?? "Image"}
      onClose={onClose}
    />
  );
}

export function Gallery({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const rawItems = list(props.images);
  const cols = compact ? 1 : Math.max(1, Math.min(4, finiteNumber(props.columns) ?? 2));
  const [selected, setSelected] = useState<{ src?: string; query?: string; caption: string | null } | null>(
    null,
  );

  const items = rawItems.map((item) => {
    if (typeof item === "string") return { src: item, query: undefined, caption: null };
    const rec = asRecord(item);
    if (rec) {
      return {
        src: optionalText(rec.src) ?? undefined,
        query: optionalText(rec.query) ?? undefined,
        caption: optionalText(rec.caption),
      };
    }
    return { src: undefined, query: undefined, caption: null };
  });

  const rows: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));

  return (
    <View style={{ gap: 8 }}>
      {rows.map((row, rIdx) => (
        <View key={rIdx} style={{ flexDirection: compact ? "column" : "row", gap: 8 }}>
          {row.map((item, cIdx) => (
            <Pressable
              key={cIdx}
              onPress={() => setSelected(item)}
              style={{
                flex: 1,
                borderRadius: 8,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface2,
                padding: 8,
                gap: 4,
              }}
            >
              {item.query ? (
                <ImageSearch props={{ query: item.query, alt: item.caption ?? item.query, single: "true" }} />
              ) : item.src ? (
                <LoadedImageView src={item.src} alt={item.caption} height={150} zoomable={false} />
              ) : null}
            </Pressable>
          ))}
        </View>
      ))}
      {selected ? <GalleryLightbox item={selected} onClose={() => setSelected(null)} /> : null}
    </View>
  );
}

interface PlaceSpec {
  name: string;
  lat: number | null;
  lng: number | null;
  note: string | null;
}

export function MapView({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const geocode = useGeocodePlace();
  const loadTile = useMapTileLoader();
  const route = props.route === true;

  const places: PlaceSpec[] = useMemo(
    () =>
      list(props.places).flatMap((item): PlaceSpec[] => {
        if (typeof item === "string") return [{ name: item, lat: null, lng: null, note: null }];
        const rec = asRecord(item);
        if (!rec) return [];
        const name = text(rec.name ?? rec.title);
        if (!name) return [];
        return [
          {
            name,
            lat: finiteNumber(rec.lat),
            lng: finiteNumber(rec.lng),
            note: optionalText(rec.note),
          },
        ];
      }),
    [props.places],
  );

  const [resolved, setResolved] = useState<
    ReadonlyArray<{ name: string; lat: number; lng: number; note: string | null }>
  >([]);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    async function run() {
      const out: { name: string; lat: number; lng: number; note: string | null }[] = [];
      let near: { lat: number; lng: number } | null = null;
      for (const place of places) {
        if (place.lat !== null && place.lng !== null) {
          near = { lat: place.lat, lng: place.lng };
          out.push({ name: place.name, lat: place.lat, lng: place.lng, note: place.note });
        } else {
          const found = await geocode(place.name, near);
          if (!live) return;
          if (found.ok) {
            near = { lat: found.lat, lng: found.lng };
            out.push({ name: place.name, lat: found.lat, lng: found.lng, note: place.note });
          } else {
            setGeoError(found.error);
          }
        }
      }
      if (live) setResolved(out);
    }
    void run();
    return () => {
      live = false;
    };
  }, [geocode, places]);

  const [containerWidth, setContainerWidth] = useState(0);
  const onMapLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.floor(event.nativeEvent.layout.width);
    if (measured > 0) {
      setContainerWidth((prev) => (prev === measured ? prev : measured));
    }
  }, []);

  const mapSize = useMemo(
    () => ({ width: containerWidth > 0 ? containerWidth : 520, height: 220 }),
    [containerWidth],
  );
  const worldPoints = useMemo(() => resolved.map((p) => project(p.lat, p.lng)), [resolved]);
  const fitted = useMemo(() => fitView(worldPoints, mapSize, 36, 15), [worldPoints, mapSize]);
  const [zoomDelta, setZoomDelta] = useState(0);
  const view = useMemo(
    () => zoomAround(fitted, fitted.zoom + zoomDelta, { left: mapSize.width / 2, top: mapSize.height / 2 }, mapSize),
    [fitted, zoomDelta, mapSize],
  );
  const tiles = useMemo(() => visibleTiles(view, mapSize, tileZoom(view)), [view, mapSize]);
  const [tileData, setTileData] = useState<ReadonlyMap<string, string>>(new Map());

  useEffect(() => {
    let live = true;
    for (const tile of tiles) {
      const k = `${tile.z}/${tile.x}/${tile.y}`;
      if (tileData.has(k)) continue;
      void loadTile(tile.z, tile.x, tile.y).then((res) => {
        if (live && res.ok) {
          setTileData((prev) => new Map(prev).set(k, res.dataUrl));
        }
      });
    }
    return () => {
      live = false;
    };
  }, [loadTile, tiles, tileData]);

  return (
    <View
      style={{
        borderRadius: 10,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
        overflow: "hidden",
        gap: 8,
      }}
    >
      {resolved.length > 0 ? (
        <View
          onLayout={onMapLayout}
          style={{ width: "100%", height: mapSize.height, backgroundColor: theme.colors.surface1, overflow: "hidden" }}
        >
          {tiles.map((tile) => {
            const uri = tileData.get(`${tile.z}/${tile.x}/${tile.y}`);
            return uri ? (
              <RNImage
                key={tile.key}
                source={{ uri }}
                style={{
                  position: "absolute",
                  left: tile.left,
                  top: tile.top,
                  width: tile.size,
                  height: tile.size,
                }}
              />
            ) : null;
          })}
          {resolved.map((place, idx) => {
            const pt = toScreen(project(place.lat, place.lng), view, mapSize);
            return (
              <View
                key={`${place.name}:${idx}`}
                style={{
                  position: "absolute",
                  left: pt.left - 11,
                  top: pt.top - 11,
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: theme.colors.accent,
                  borderWidth: 2,
                  borderColor: theme.colors.surface0,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: theme.colors.accentForeground, fontSize: 10, fontWeight: "700" }}>
                  {idx + 1}
                </Text>
              </View>
            );
          })}
          <View style={{ position: "absolute", right: 8, top: 8, gap: 4 }}>
            <Pressable
              onPress={() => setZoomDelta((d) => d + 1)}
              style={{
                width: 44,
                height: 44,
                borderRadius: 6,
                backgroundColor: theme.colors.surface0,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "700" }}>+</Text>
            </Pressable>
            <Pressable
              onPress={() => setZoomDelta((d) => d - 1)}
              style={{
                width: 44,
                height: 44,
                borderRadius: 6,
                backgroundColor: theme.colors.surface0,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "700" }}>−</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <View style={{ padding: 10, gap: 6 }}>
        {places.map((p, idx) => (
          <View key={`${p.name}:${idx}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                backgroundColor: theme.colors.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: theme.colors.accentForeground, fontSize: 10.5, fontWeight: "700" }}>
                {idx + 1}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>
                {p.name}
                {route && idx < places.length - 1 ? " →" : ""}
              </Text>
              {p.note ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{p.note}</Text>
              ) : null}
            </View>
          </View>
        ))}
        {geoError ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>{geoError}</Text>
        ) : null}
      </View>
    </View>
  );
}

export function Hotspots({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const img = imageRef(text(props.image));
  const { points, problems } = hotspotPoints(list(props.points));
  const [active, setActive] = useState<number>(points[0]?.number ?? 1);

  return (
    <View style={{ gap: 8 }}>
      {img.kind === "load" ? <LoadedImageView src={img.src} height={220} /> : null}
      <View style={{ gap: 6 }}>
        {points.map((pt) => {
          const isSelected = active === pt.number;
          return (
            <Pressable
              key={pt.number}
              onPress={() => setActive(pt.number)}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 8,
                padding: 8,
                borderRadius: 8,
                borderWidth: isSelected ? 1.5 : StyleSheet.hairlineWidth,
                borderColor: isSelected ? theme.colors.foregroundMuted : theme.colors.border,
                backgroundColor: theme.colors.surface2,
              }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  backgroundColor: isSelected ? theme.colors.accent : theme.colors.surface1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    color: isSelected ? theme.colors.accentForeground : theme.colors.foreground,
                    fontSize: 11,
                    fontWeight: "700",
                  }}
                >
                  {pt.number}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>
                  {pt.title}
                </Text>
                {pt.text ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{pt.text}</Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
        {problems.map((p, i) => (
          <ErrorLine key={i} message={p} />
        ))}
      </View>
    </View>
  );
}
