/** Sender svaret (i visningsposisjoner). `null` = ikke svart (tiden gikk ut). */
export type Answer = (a: Record<string, unknown> | null) => void;

/** Ett steg i «Mer eller mindre»: serveren gir verdien til neste kort. */
export type Step = (higher: boolean) => Promise<{ value: string; ok: boolean; done: boolean } | null>;
