// oxlint-disable max-classes-per-file -- each error is one line, and they are read together
import { Data } from "effect";

type WithMessage = { readonly message: string };

export class NotFoundError extends Data.TaggedError("NotFoundError")<WithMessage> {}
export class ConflictError extends Data.TaggedError("ConflictError")<WithMessage> {}
export class DatabaseFileError extends Data.TaggedError("DatabaseFileError")<WithMessage> {}
export class InvalidRequestError extends Data.TaggedError("InvalidRequestError") {}
export class ForeignRequestError extends Data.TaggedError("ForeignRequestError") {}
