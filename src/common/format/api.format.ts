export type ResponseType<T = unknown> = {
  data: T | null;
  message: string;
};
