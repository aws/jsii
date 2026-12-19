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

The text before the first tag is the _documentation text_. The compiler MUST split it into `summary` and `remarks`
(`splitSummary` in `src/assembler.ts`) with these rules, in this order:

1. The text has paragraphs when it holds a blank line. The first paragraph is the text up to the first blank line.
   When there is more than one paragraph and the first has fewer than 20 words, it is the summary. Words are the parts
   of the paragraph between single spaces, so a line break does not separate words. A paragraph wrapped over many
   short lines can count as fewer than 20 words.
2. Otherwise the summary is the first sentence of the whole text, if there is one. A sentence is the text from its
   start up to the first `.`, `!`, `?` or `;`, and it only exists when that mark is followed by a space or a line
   break. The text is searched from its start, so the sentence has no other `.`, `!`, `?` or `;` before its end, and it
   can go over several lines, and over a blank line.
3. When there is no such sentence, the first paragraph is the summary.

The `summary` is trimmed, its line breaks are replaced by spaces, and a `.` is added when it does not end with `.`, `!`,
`?` or `;`. The `remarks` are everything after the summary, trimmed, with their line breaks kept. They are left out when
empty. A text that is empty has no `summary` and no `remarks`.

The same split is used for the text of a parameter (its own comment, a line break, then its `@param` text) and for
inherited text (the text of the base, a line break, then the own text). See [Parameters](#parameters) and
[Inheritance](#inheritance).

| Comment text                        | `summary`                   | `remarks`            | Rule |
| ----------------------------------- | --------------------------- | -------------------- | ---- |
| `Creates a bucket`                  | `Creates a bucket.`         |                      | 3    |
| `Creates a bucket.` + blank + `Buckets are global.` | `Creates a bucket.` | `Buckets are global.` | 1 |
| `First. Second.`                    | `First.`                    | `Second.`            | 2    |
| `First.` + line break + `Second.`   | `First.`                    | `Second.`            | 2    |
| `The resource type;` + line break + `ex: AWS::S3::Bucket` | `The resource type;` | `ex: AWS::S3::Bucket` | 2 |
| `Line one` + line break + `line two` + blank + `More.` | `Line one line two.` | `More.`      | 1    |

!!! note "Surprising cases"
    - A mark that is not followed by a space or a line break does not end a sentence. This includes a tab, and the end
      of the text. `Version 1.2 of X. More.` and `Use e.g. a bucket.` have no sentence at all: the whole first
      paragraph is the summary (`Version 1.2 of X. More.` and `Use e.g. a bucket.`), and there are no `remarks`.
    - The first sentence has to start the text, and a `.` inside of it ends the search: `e.g. a bucket. More.` has no
      sentence either, and gives the summary `e.g. a bucket. More.`.
    - A paragraph of 20 words or more with no sentence mark followed by a space, and a next paragraph that has one, gives
      a summary that goes over the paragraphs: `w0 ... w19` + blank + `Rest. More.` has the summary `w0 ... w19 Rest.`.
    - A first paragraph of fewer than 20 words is the summary even when it has several sentences: `One. Two.` + blank +
      `Three.` has the summary `One. Two.`.
    - Words are counted between spaces. `Short one.` and 24 more words on one line, then a blank line and `Rest.`, has
      the summary `Short one.`. With the 24 words one per line, the summary is `Short one. w0 ... w23.`.

```ts
/**
 * Use e.g. a bucket. Then more.
 */
```

```json
{ "summary": "Use e.g. a bucket. Then more." }
```

!!! note "Not TSDoc"
    TSDoc has a summary section (the text before the first block tag) and a `@remarks` block. _jsii_ has no such
    model: it splits the text as above. `@remarks` is not lifted, so it is a [custom tag](#tags) like any other.

## Tags

Every block tag MUST be stored in `docs.custom` under its name, unless the compiler lifts it into a field of the
assembly `docs`, or does not store it. The text of a tag is stored as written, trimmed. A tag with no text is stored as
`"true"`. A tag that is written twice keeps the last text. Tag names are case sensitive.

| Tag                         | Lifted to                                  |
| --------------------------- | ------------------------------------------ |
| `@default`, `@defaultValue` | `default`                                  |
| `@deprecated`               | `deprecated`, and `stability: deprecated`  |
| `@example`                  | `example`                                  |
| `@returns`, `@return`       | `returns`                                  |
| `@see`                      | `see`                                      |
| `@subclassable`             | `subclassable: true`                       |
| `@stability <value>`        | `stability`                                |
| `@experimental`, `@stable`  | `stability: experimental` or `stable`      |

Of two aliases, the first of the table that is present is lifted, and the other stays in `custom`. For example,
`@default 1` and `@defaultValue 2` give `default: "1"` and `custom.defaultValue: "2"`.

`@subclassable`, `@experimental`, `@stable`, `@struct`, `@internal` and the block tag `@inheritDoc` are _flag_ tags. A
flag tag takes no value: writing it means true. Authors MUST NOT write text after a flag tag. The compiler ignores
such text and reports nothing, so `@subclassable false` is `subclassable: true`, and `@stable no` is `stable`.

The compiler does not store `@param`, which moves to the parameter (see [Parameters](#parameters)), and `@jsii` and
`@struct`, which are hints for the compiler. Any other tag, such as `@remarks`, `@Default` or `@since`, is a custom
tag.

### Stability

`@stability` MUST be one of `stable`, `experimental`, `external` or `deprecated`, otherwise the compiler reports
JSII7999. Only one of `@stability`, `@experimental` and `@stable` can be used (JSII7999). `@deprecated` sets the
stability to `deprecated`, and is JSII7999 with another stability, or with no text. A member without a stability
takes the one of its type.

### Visibility

The compiler leaves out the declarations that have `@internal`. A member whose name starts with an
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

The key of a custom tag is its name as written, without the `@`.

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
parameter of it MUST be reported as JSII7000 (a warning). Constructors are not checked today
([aws/jsii-compiler#3573](https://github.com/aws/jsii-compiler/issues/3573), open).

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
    TSDoc separates the name from the text with a hyphen: `name - text`. Current releases of the compiler keep the
    hyphen in the text, until [aws/jsii-compiler#3572](https://github.com/aws/jsii-compiler/pull/3572) (open) lands. It
    SHOULD drop a `-` that follows the name and is followed by white space or the end of the text. A `-` that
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
