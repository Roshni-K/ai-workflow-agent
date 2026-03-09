/**
 * Shared HITL (Human-in-the-Loop) Node
 *
 * GRAPH PAUSED
 * interruptBefore hitl
 * present errors + context
 * wait for human input
 * Input: human decision
 *
 * This is a generic HITL node that can be used across different subgraphs.
 * It pauses graph execution and waits for human input before proceeding.
 */

/**
 * Generic HITL node that works with any state type
 *
 * @param state - The current state (can be from any subgraph)
 * @returns The state unchanged (graph pauses here automatically)
 */
export async function hitlNode<TState>(
  _state: TState
): Promise<Partial<TState>> {
  // TODO: Implement
  // const hitlService = new HITLService();
  //
  // // Extract threadId if available (common across all states)
  // const threadId = (state as any).threadId;
  //
  // await hitlService.notifyHuman(threadId, {
  //   state,
  //   // Additional context can be extracted based on state type
  // });
  //
  // // Graph pauses here automatically (interruptBefore)
  // return state;

  throw new Error('hitlNode not implemented');
}