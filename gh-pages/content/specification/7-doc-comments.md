# Doc comments

## Preamble

The key words "MUST", "MUST NOT", "SHOULD" and "MAY" in this document are to be interpreted as described in [RFC 2119].

This document specifies how the _jsii_ compiler turns the doc comments of **TypeScript** declarations into the `docs`
of the _jsii_ assembly (the `Docs` interface of `@jsii/spec`). Tools that read an assembly, such as `jsii-pacmak` and
`jsii-docgen`, can rely on it.

Doc comments are parsed as specified by [TSDoc]. This document only covers what _jsii_ adds to TSDoc, and where it
differs from it. The behavior described here is that of the `jsii` compiler (`src/doc-comments.ts` and
`src/assembler.ts`).

[RFC 2119]: https://www.rfc-editor.org/rfc/rfc2119
[TSDoc]: https://tsdoc.org

## Which comment is read

The compiler MUST read the doc comment (`/** ... */`) that is the last one before the declaration. Other comments
(`//` and `/* ... */`) are ignored.

A comment on the same line as the previous token belongs to that token. The exception is a parameter, which can be
documented in place: `(/** the name */ name: string)`.

A symbol with several declarations (a getter and its setter, overloads) has the comments of all of them. Their texts
are joined with a line break, and a text that occurs twice is kept once. Their tags are read as if they were in one
comment.

## Summary and remarks

The text before the first tag is the _documentation text_. The compiler MUST split it into `summary` and `remarks`:

1. When the text has more than one paragraph, and the first paragraph has fewer than 20 words, the first paragraph is
   the summary.
2. Otherwise the first sentence is the summary. A sentence ends with `.`, `!`, `?` or `;`, followed by a space or a
   line break.
3. When there is no such sentence, the first paragraph is the summary.

The rest, trimmed, is the `remarks`. Line breaks in the summary become spaces. When the summary does not end with
`.`, `!`, `?` or `;`, a `.` is added. A text that is empty has no `summary` and no `remarks`.

```ts
/**
 * Creates a bucket
 *
 * Buckets are global.
 */
```

```json
{ "summary": "Creates a bucket.", "remarks": "Buckets are global." }
```

!!! bug "Deviation from TSDoc"
    The `@remarks` tag has no special meaning, although the `Docs` interface says it has. It is a custom tag
    (see [below](#custom-tags)), and the text before the first tag is split as above.

## Tags

The compiler MUST accept any tag name. TSDoc only accepts the names it is configured with. The compiler also reads
every tag as a block tag: the text of a tag goes up to the next tag. Tag names are case sensitive (`@Default` is a
custom tag). A tag that is written twice keeps the last text. The text of a tag is stored as written, trimmed, and
the compiler does not interpret it, with the exception of `@example` and `@param`.

| Tag                         | Stored as                                  |
| --------------------------- | ------------------------------------------ |
| `@default`, `@defaultValue` | `default`                                  |
| `@deprecated`               | `deprecated`, and `stability: deprecated`  |
| `@example`                  | `example`                                  |
| `@returns`, `@return`       | `returns`                                  |
| `@see`                      | `see`                                      |
| `@subclassable`             | `subclassable: true` (any text is ignored) |
| `@stability <value>`        | `stability`                                |
| `@experimental`, `@stable`  | `stability: experimental` or `stable`      |
| `@param`                    | the `docs` of the parameter                |
| `@struct`, `@jsii`          | not stored, they are hints and directives  |
| `@internal`                 | not stored, see [Visibility](#visibility)  |
| any other                   | `custom`                                   |

When both of a pair of aliases are written, only the first of the table is read, and the other is a custom tag (for
example `custom.defaultValue`, `custom.return`).

### Stability

`@stability` MUST be one of `stable`, `experimental`, `external` or `deprecated`, otherwise the compiler reports
JSII7999. Only one of `@stability`, `@experimental` and `@stable` can be used (JSII7999). `@deprecated` sets the
stability to `deprecated`, and is JSII7999 with another stability, or with no text. A member without a stability
takes the one of its type.

### Visibility

`@internal` is not stored. The compiler leaves out the declarations that have it. A member whose name starts with an
underscore MUST have it (JSII8006).

### Examples

A `@example` that is one code fence (with or without a language) and nothing else MUST be stored as the code inside
the fence. The compiler keeps the indentation of the code. Any other text is stored as written. When it still has a
fence, the compiler reports JSII7999.

An unknown tag after an `@example` is part of the example, so decorators can be written in it. A known tag (see
`KNOWN_TAGS` in `src/doc-comments.ts`) ends it.

```ts
/**
 * @example
 * ```ts
 * @Component({})
 * class A {}
 * ```
 * @default 1
 */
```

```json
{ "example": "@Component({})\nclass A {}", "default": "1" }
```

### Custom tags

A tag that is not in the table is stored in `custom`, by name as written, without the `@`. A tag without text has the
value `"true"`.

```ts
/**
 * @since 2.0
 * @foo
 */
```

```json
{ "custom": { "since": "2.0", "foo": "true" } }
```

A name with a hyphen is no tag name, so `@other-tag` stays in the text before it. A colon after a name makes the whole
tag text: `@default: x` is part of the summary.

## Parameters

`@param` is the only tag that is not stored with the declaration it is written on. Its text MUST be stored in the
`docs.summary` of the parameter with that name, after the doc comment of the parameter itself, and the result is split
into `summary` and `remarks` as above. A parameter only has `summary` and `remarks`; other tags in its own comment are
checked, but not stored.

The name of the parameter is written `name`, `[name=default]` or `{Type} name`. A `@param` of a method that names no
parameter of it MUST be reported as JSII7000 (a warning). Constructors are not checked.

```ts
/**
 * @param a the first
 * @param {number} b - the second
 */
public m(a: string, b: number) {}
```

```json
[{ "name": "a", "docs": { "summary": "the first." } }, { "name": "b", "docs": { "summary": "the second." } }]
```

!!! bug "Proposed"
    TSDoc separates the name from the text with a hyphen: `name - text`. The compiler currently keeps the hyphen in the
    text. It SHOULD drop a `-` that follows the name and is followed by white space or the end of the text. A `-` that
    is part of the text, as in `-1` or `--flag`, MUST be kept. The example above is how the rule reads, not what the
    compiler does today.

A parameter without docs takes, in this order: the `@param` of the same parameter of the function named by an
`{@inheritDoc}` tag, and for a constructor, the documentation of the property with the same name of a super type.

## Inline tags

Inline tags (`{@link}`, `{@linkcode}`, and others) MUST be kept in the text as written. The compiler does not resolve
them. A line break inside the braces becomes a space. A tag that is not closed is text.

!!! bug "Deviation from TSDoc"
    The javadoc form `{@link url label}` (without `|`) is kept as written, and is not an error.

```ts
/** See {@link Bucket | the
 * bucket}. */
```

```json
{ "summary": "See {@link Bucket | the bucket}." }
```

## Inheritance

### Members without documentation

A class or interface member with no text of its own MUST take the `summary` and `remarks` of the member with the same
name of the first super type that has them. Super types are searched `extends` first, then `implements`, and each of
them goes up its own hierarchy. Tags are not inherited.

### `{@inheritDoc}`

A member with `@inheritDoc` or `@inheritdoc` (block tags) or `{@inheritDoc}` without a reference has the documentation text
of the base member, then a line break, then its own text. The result is split into `summary` and `remarks`. The block
tag is also stored as `custom.inheritDoc`.

A member with `{@inheritDoc Reference}` (for example `Base.method`) has the text of the declaration it names,
then the text of the declarations that one names, and so on, then its own text. The tag is not part of the text. When
the member has no `@returns`, it takes the first one of that chain. The reference is looked up from where the tag is
written. A reference that is not found, or that has a package (`package#Base.method`), gives JSII7002 (a warning)
and nothing is inherited.

## Diagnostics

| Code    | Level   | When                                                                       |
| ------- | ------- | -------------------------------------------------------------------------- |
| JSII7000 | warning | `@param` of a method names no parameter                                    |
| JSII7001 | error   | `@struct` or `@jsii struct` is on something that is not an interface       |
| JSII7002 | warning | `{@inheritDoc}` names a declaration that is not found                      |
| JSII7999 | error   | invalid `@stability`, `@deprecated` or `@example` (see above)              |

## What readers can assume

- `summary` ends with punctuation and has no line break. `remarks` can have both.
- Every value is the text as written by the author, and may have markdown and inline tags.
- `stability`, when present, is one of `stable`, `experimental`, `external` or `deprecated`.
- `custom` values are never empty.
- A parameter has no docs other than `summary` and `remarks`.
- A tag the compiler does not know is never an error, so readers MUST ignore the `custom` keys they do not know.
