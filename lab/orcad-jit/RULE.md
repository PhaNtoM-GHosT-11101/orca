# Pass rule: a Bun server's terminal daemon on Bun AOT against the same server with the Node daemon

Written before the first result. Linux x64 CI machines, synthetic data only. All arms are the same build,
up together in one job, one active at a time, order random within each round.

Arms: `nodeA`, `nodeB` (Bun server, Node daemon, identical), `bund` (Bun server, Bun daemon),
`today` (Node server, Node daemon: what hosts run now, reported only).

Statistic as before: paired difference to the mean of nodeA and nodeB, 95% interval by bootstrap over rounds.

| Row                          | Upper end of the interval must be at most |
| ---------------------------- | ----------------------------------------- |
| Typing during a flood, p50   | 2 ms                                      |
| Typing during a flood, p95   | 4 ms                                      |
| Ctrl+C until the prompt, p50 | 2 ms                                      |
| Ctrl+C until the prompt, p95 | 4 ms                                      |
| Quiet typing, p95            | 1 ms                                      |
| 10 MB plain output           | 3%                                        |
| 5 MB colour output           | 3%                                        |

1. nodeB - nodeA must lie within the same margin both ways, or the row is "not resolved" and not a pass.
2. No failed operation in `bund` beyond the worse Node arm.
3. Memory, server plus daemon private pages: lower than nodeA after start and 20 s after the last flood.
4. One run decides. A repeat is allowed only for rows that were not resolved, with the same binaries.

## Short check on the rebased code (fixed before its first result)

Same arms, operations and margins, 3 jobs of 40 rounds. The decision stays with the 487-round run. This check fails only if
a row says `FAIL (slower)`, `bund` has extra failed operations, or its memory is not lower than `nodeA`. `NOT PROVEN` or
`NOT RESOLVED` with this few rounds is reported as such, not as a pass.
