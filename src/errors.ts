import * as Schema from "effect/Schema"

export class SpecDecodeError extends Schema.TaggedError<
  SpecDecodeError,
  { readonly brand: unique symbol }
>()("SpecDecodeError", {
  message: Schema.String,
  path: Schema.optional(Schema.String)
}) {}

export class CompileError extends Schema.TaggedError<
  CompileError,
  { readonly brand: unique symbol }
>()("CompileError", {
  message: Schema.String
}) {}

export class CheckFailureError extends Schema.TaggedError<
  CheckFailureError,
  { readonly brand: unique symbol }
>()("CheckFailureError", {
  issues: Schema.Array(Schema.String)
}) {}

export class PrSourceError extends Schema.TaggedError<
  PrSourceError,
  { readonly brand: unique symbol }
>()("PrSourceError", {
  command: Schema.String,
  message: Schema.String
}) {}

export class CliUsageError extends Schema.TaggedError<
  CliUsageError,
  { readonly brand: unique symbol }
>()("CliUsageError", {
  message: Schema.String
}) {}

export type VisualError =
  | SpecDecodeError
  | CompileError
  | CheckFailureError
  | PrSourceError
  | CliUsageError
