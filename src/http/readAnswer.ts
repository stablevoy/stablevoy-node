/** The largest answer that is read. The API allows an export of 100,000 rows, so a legitimate file stays below it. */
export const MAX_ANSWER_BYTES = 256 * 1024 * 1024;

/**
 * The body of an answer as text, or null when it is longer than `maxBytes`: then reading stops and the connection is given
 * up. The body is read piece by piece, which works for a web stream and for the Node stream a fetch of the caller may give.
 */
export async function readAnswer(response: Response, maxBytes: number): Promise<string | null> {
  if (response.body === null) return '';
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
