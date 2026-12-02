---
changes:
  - id: orm-update-one-type-argument
    summary: |
      `update` on an ORM collection has a second type parameter, so a call with one explicit type argument, such as `update<Values>(...)`, no longer compiles. Remove the type argument.
    detection:
      glob: "**/*.{ts,tsx,mts,cts}"
      matches:
        - '\.update<'
  - id: orm-update-first-parameter-field
    summary: |
      A type that reads a field from the first parameter of `update`, such as `Parameters<Db['public']['Post']['update']>[0]['comments']`, no longer compiles. Write `MutationUpdateInput<Contract, 'Post'>['comments']`. In code generic over the model, read a relation callback's mutator with `... extends (mutator: infer P) => unknown ? P : never` instead of `Parameters<NonNullable<MutationUpdateInput<C, M>[R]>>`.
    detection:
      glob: "**/*.{ts,tsx,mts,cts}"
      matches:
        - 'Parameters<[^>]*update[^>]*>\[0\]\['
        - 'Parameters<NonNullable<MutationUpdateInput<'
  - id: orm-update-function-on-model-without-relations
    summary: |
      On a model without relations, a function passed to `update` compiled as the object form and the call changed nothing. It is now the callback form: it is called and the values it returns are written. Do not edit such a call: report it to the user, say what it did before and what it does now, and ask.
    detection:
      glob: "**/*.{ts,tsx,mts,cts}"
      matches:
        - '\.update\(\s*(?:async\s+)?(?:\([^()]*\)|[\w$]+)\s*=>'
        - '\.update\(\s*(?:async\s+)?function\b'
---

# `update` takes a callback

`update` on an ORM collection from `@prisma/orm-postgres/orm-client` and the other database entries now takes a callback that returns the values to set, as `updateAll` and `updateAndCount` do.

## `orm-update-one-type-argument`

`update` has two type parameters. Remove an explicit type argument from a call to `update`; the types are inferred from the argument.

## `orm-update-first-parameter-field`

The first parameter of `update` is a union of the object form and the callback, so a type that indexes it by a field no longer compiles. `MutationUpdateInput<Contract, 'Post'>['comments']` names the type that `Parameters<Db['public']['Post']['update']>[0]['comments']` named. In a type generic over the model `M`, `Parameters<NonNullable<MutationUpdateInput<C, M>[R]>>` no longer compiles; write `NonNullable<MutationUpdateInput<C, M>[R]> extends (mutator: infer P) => unknown ? P : never`.

## `orm-update-function-on-model-without-relations`

On a model without relations, `update` accepted any function and any object that shares no field with the model as its object form, and the call ran as `update({})`, changing nothing. `update(() => 5)` compiled. Now:

- a function passed to `update` is the callback form: it is called, its result is type-checked, and the values it returns are written;
- an object that shares no field with the model no longer compiles.

So a call that still compiles after the upgrade can write where it wrote nothing before, and a call that no longer compiles must not be changed to compile. The detection finds a function written inline in the call; a function passed by name is found by reading each `update` call on a model without relations, or by the new type error. Do not edit such a call. Report each one to the user, say that before the upgrade it changed nothing and that now it writes the values the function returns (or does not compile), and ask.
