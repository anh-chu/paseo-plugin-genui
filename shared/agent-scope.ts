/** Creation labels are available on request.config, before the agent has an ID. */
export function shouldSkipSpawnedAgent(enabled: boolean, labels: Readonly<Record<string, string>> = {}): boolean {
  return enabled && Boolean(labels["paseo.parent-agent-id"]?.trim()) && labels["usage-router"] !== "handoff";
}
