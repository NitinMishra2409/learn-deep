# Animations are step scripts drawn by a fixed renderer, not model-written code

An Animation is a JSON step script that the Ask model writes and the client draws with a fixed set of building blocks (array + pointers, grid, linked list, tree, graph, stack/queue, scope boxes, hash map, free text/equation). The model only picks the example and writes each step's state and caption, so a weak or small model can get captions wrong but can never break the drawing. Generated Animations are saved as files (per ADR 0001): under their Topic when the request matches one, otherwise under a short concept name. They are reused and can be regenerated.

## Considered options

- **Model writes HTML/JS run in a sandboxed iframe**: can draw anything, but output is flaky, inconsistent in look, and often broken. Rejected; it is also not used as a fallback. A request no building block can draw gets "can't animate this yet" and is logged, which shows which block to build next.
- **Model writes the algorithm, the server runs it to produce the steps**: steps can't be made up. Planned as the next stage for algorithm Animations once the renderer exists.

## Consequences

- Building blocks ship one per PR: array + pointers, then stack/queue + scope boxes, tree, graph (git commit histories reuse it), grid, then the rest.
- While Ask is limited to hints, an Animation shows only the Topic on a generic example, never the Problem's own input.
- Watching an Animation counts toward no Session, Light Session or Check.
