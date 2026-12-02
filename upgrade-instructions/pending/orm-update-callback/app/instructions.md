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
      On a model without relations, a function passed to `update` compiled as the object form and the call changed nothing; it is now the callback form, and the values it returns are written. An object held in a variable with no field of the model and a key that is not a field compiled and failed with `ORM.FIELD_UNKNOWN`; it no longer compiles. Do not edit such a call: report it to the user, say what it did before and what it does now, and ask.
    detection:
      glob: "**/*.{ts,tsx,mts,cts}"
      matches:
        - '\.update\(\s*(?:async\s+)?(?:\([^()]*\)|[\w$]+)\s*=>(?!\s*\[)'
        - '\.update\(\s*(?:async\s+)?function\b'
---

# `update` takes a callback

`update` on an ORM collection from `@prisma/orm-postgres/orm-client` and the other database entries now takes a callback that returns the values to set, as `updateAll` and `updateAndCount` do.

## `orm-update-one-type-argument`

`update` has two type parameters. Remove an explicit type argument from a call to `update`; the types are inferred from the argument.

## `orm-update-first-parameter-field`

The first parameter of `update` is a union of the object form and the callback, so a type that indexes it by a field no longer compiles. `MutationUpdateInput<Contract, 'Post'>['comments']` names the type that `Parameters<Db['public']['Post']['update']>[0]['comments']` named. In a type generic over the model `M`, `Parameters<NonNullable<MutationUpdateInput<C, M>[R]>>` no longer compiles; write `NonNullable<MutationUpdateInput<C, M>[R]> extends (mutator: infer P) => unknown ? P : never`.

## `orm-update-function-on-model-without-relations`

On a model without relations, `update` accepted two arguments as its object form that it now treats differently:

- A function, such as `update(() => 5)`, ran as `update({})`: it read the row and changed nothing. Now it is the callback form: it is called, its result is type-checked, and the values it returns are written.
- An object held in a variable, with no field of the model and a key that is not a field, compiled (an object literal was already refused) and failed at run time with `ORM.FIELD_UNKNOWN`. Now it does not compile.

So a call that still compiles after the upgrade can write where it wrote nothing before, and a call that no longer compiles must not be changed to compile. The detection finds a function written inline in the call; a function passed by name, and an object held in a variable, are found by the new type error or by reading each `update` call on a model without relations. The detection also finds `table.update(callback)` calls of the SQL query builder, which this change does not affect; check that a call is on an ORM collection of a model without relations before reporting it. Do not edit such a call. Report each one to the user and ask: for a function, say that before the upgrade the call changed nothing and that now it writes the values the function returns, or does not compile; for an object, say that before the upgrade the call failed with `ORM.FIELD_UNKNOWN` and that now it does not compile.
