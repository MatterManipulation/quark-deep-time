/** Goes on with work once the page has seen to its own, without the wait a browser puts
 * between timers that follow each other. Answers how to call it off. */
export function soon(work: () => void): () => void {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    work();
  };
  port2.postMessage(undefined);
  return () => port1.close();
}
