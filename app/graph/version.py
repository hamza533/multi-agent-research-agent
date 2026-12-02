"""Graph version stored on every run. Bump it whenever a change to nodes, edges or state keys
would break resuming a checkpoint written by the previous version (see AGENTS.md "Gotchas" and
the "Graph versions" table in docs/DECISIONS.md)."""

GRAPH_VERSION = "1"
