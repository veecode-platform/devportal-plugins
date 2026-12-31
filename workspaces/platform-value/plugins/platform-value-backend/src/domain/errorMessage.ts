/** The message of an error, without the user and password of the addresses in it. */
export function errorMessage(error: unknown): string {
  return withoutUserinfo(
    error instanceof Error ? error.message : String(error),
  );
}

/** Takes the user and password out of every address in a text. */
export function withoutUserinfo(text: string): string {
  return text.replace(/:\/\/[^\s/?#]*@/g, '://');
}
