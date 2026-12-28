// oxlint-disable max-classes-per-file -- each error is one line, and they are read together
import { Data } from "effect";

type WithMessage = { readonly message: string };

export class InvalidDataError extends Data.TaggedError("InvalidDataError")<WithMessage> {}
export class NotFoundError extends Data.TaggedError("NotFoundError")<WithMessage> {}
export class ClaudeCodeError extends Data.TaggedError("ClaudeCodeError")<WithMessage> {}
export class GitError extends Data.TaggedError("GitError")<WithMessage> {}
export class LessonFormatError extends Data.TaggedError("LessonFormatError")<WithMessage> {}
export class DrawingError extends Data.TaggedError("DrawingError")<WithMessage> {}
export class BusyError extends Data.TaggedError("BusyError")<WithMessage> {}
export class InvalidRequestError extends Data.TaggedError("InvalidRequestError") {}
export class ForeignRequestError extends Data.TaggedError("ForeignRequestError") {}
