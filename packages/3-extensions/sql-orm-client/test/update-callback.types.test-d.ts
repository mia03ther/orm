import type {
  ContractWithTypeMaps,
  ExtractCodecTypes,
  TypeMapsPhantomKey,
} from '@internal/sql-contract/types';
import type { Expression } from '@internal/sql-relational-core/expression';
import { describe, expectTypeOf, test } from 'vitest';
import type { Collection } from '../src/collection';
import type { Filtered, MutationUpdateInput } from '../src/exports/index';
import type { ModelCallbackTools, VariantAwareModelAccessor } from '../src/types';
import type { Contract as SoftDeleteContract } from './fixtures/soft-delete/generated/contract';
import type { TestContract } from './helpers';

type TwoEnumsContract = ContractWithTypeMaps<
  Omit<TestContract, TypeMapsPhantomKey>,
  {
    codecTypes: ExtractCodecTypes<TestContract>;
    fieldInputTypes: { public: { User: { name: 'a' | 'b'; email: 'x' | 'y' } } };
  }
>;

type Mutator<
  M extends 'Post' | 'User',
  R extends keyof MutationUpdateInput<TestContract, M, 'public'>,
> =
  NonNullable<MutationUpdateInput<TestContract, M, 'public'>[R]> extends (
    mutator: infer P,
  ) => unknown
    ? P
    : never;

declare const posts: Collection<TestContract, 'Post'>;
declare const users: Collection<TestContract, 'User'>;
declare const twoEnums: Collection<TwoEnumsContract, 'User'>;
declare const comments: Collection<TestContract, 'Comment'>;
declare const tags: Collection<SoftDeleteContract, 'Tag'>;
declare const textList: Expression<{ codecId: 'pg/text@1'; nullable: false; many: true }>;

const matching = posts.where({ id: 1 });
const objectForm = matching.update({ title: 'Draft' });

describe('update with a callback', () => {
  test('types the model and the tools as updateAll does', () => {
    matching.update((model, tools) => {
      expectTypeOf(model).toEqualTypeOf<
        VariantAwareModelAccessor<TestContract, 'Post', undefined, 'public'>
      >();
      expectTypeOf(tools).toEqualTypeOf<ModelCallbackTools<TestContract, 'Post', 'public'>>();
      return {};
    });
  });

  test('returns what the object form returns, after select and include too', () => {
    expectTypeOf(objectForm).not.toBeAny();
    expectTypeOf(
      matching.update((p, { fns }) => ({
        title: 'Draft',
        userId: p.views,
        views: fns.raw`${p.views} + 1`.returns('pg/int4@1'),
      })),
    ).toEqualTypeOf(objectForm);
    const selected = matching.select('id', 'title');
    expectTypeOf(selected.update((p) => ({ title: p.title }))).toEqualTypeOf(
      selected.update({ title: 'Draft' }),
    );
    const included = matching.include('author');
    expectTypeOf(included.update((p) => ({ title: p.title }))).toEqualTypeOf(
      included.update({ title: 'Draft' }),
    );
  });

  test('takes an empty object and a block body', () => {
    expectTypeOf(matching.update(() => ({}))).toEqualTypeOf(objectForm);
    expectTypeOf(
      matching.update((p) => {
        return { title: p.title };
      }),
    ).toEqualTypeOf(objectForm);
  });

  test('gives a relation callback the mutator of the object form, beside scalar values or alone', () => {
    matching.update((p) => ({
      title: p.title,
      comments: (comments) => {
        expectTypeOf(comments).not.toBeAny();
        expectTypeOf(comments).toEqualTypeOf<Mutator<'Post', 'comments'>>();
        return comments.create([{ id: 1, body: 'First' }]);
      },
    }));
    matching.update(() => ({
      author: (author) => {
        expectTypeOf(author).not.toBeAny();
        expectTypeOf(author).toEqualTypeOf<Mutator<'Post', 'author'>>();
        return author.connect({ id: 1 });
      },
    }));
    users.where({ id: 1 }).update((u) => ({
      name: u.email,
      profile: (profile) => {
        expectTypeOf(profile).not.toBeAny();
        expectTypeOf(profile).toEqualTypeOf<Mutator<'User', 'profile'>>();
        return profile.create({ id: 1, bio: 'Hi' });
      },
    }));
  });

  test('takes the values of a generic helper typed with MutationUpdateInput', () => {
    const write = <M extends 'Post' | 'User'>(
      collection: Filtered<Collection<TestContract, M>>,
      data: MutationUpdateInput<TestContract, M>,
    ) => collection.update(data);
    write(matching, { title: 'Draft' });
  });

  test('refuses a column of another codec', () => {
    // @ts-expect-error id is an int4 column, name is text
    twoEnums.where({ id: 1 }).update((u) => ({ name: u.id }));
  });

  test('refuses a nullable expression for a non-null field', () => {
    // @ts-expect-error invitedById is nullable, id is not
    twoEnums.where({ id: 1 }).update((u) => ({ id: u.invitedById }));
  });

  test('refuses a column with other values', () => {
    // @ts-expect-error the email values are not name values
    twoEnums.where({ id: 1 }).update((u) => ({ name: u.email }));
  });

  test('refuses an unknown key alone', () => {
    // @ts-expect-error nope is not a field of Post
    matching.update(() => ({ nope: 1 }));
  });

  test('refuses an unknown key beside a valid field', () => {
    // @ts-expect-error nope is not a field of Post
    matching.update((p) => ({ title: p.title, nope: 1 }));
  });

  test('refuses an unknown key beside a relation callback', () => {
    // @ts-expect-error nope is not a field of Post
    matching.update(() => ({ comments: (c) => c.create([{ id: 1, body: 'x' }]), nope: 1 }));
  });

  test('refuses a relation value that is not a callback', () => {
    // @ts-expect-error comments takes a mutator callback
    matching.update(() => ({ comments: 1 }));
  });
});

describe('update with a callback on a model without relations', () => {
  const comment = comments.where({ id: 1 });

  test('returns what the object form returns', () => {
    expectTypeOf(comment.update((c) => ({ body: c.body }))).toEqualTypeOf(
      comment.update({ body: 'Hi' }),
    );
  });

  test('refuses an unknown key', () => {
    // @ts-expect-error nope is not a field of Comment
    comment.update(() => ({ nope: 1 }));
  });

  test('refuses a wrong plain value', () => {
    // @ts-expect-error body takes a string
    comment.update(() => ({ body: 1 }));
  });

  test('refuses a column of another codec', () => {
    // @ts-expect-error postId is an int4 column, body is text
    comment.update((c) => ({ body: c.postId }));
  });

  test('refuses a callback that returns no object', () => {
    // @ts-expect-error the callback returns a number
    comment.update(() => 5);
  });
});

describe('update with a callback and list expressions', () => {
  test('refuses a list expression for a scalar field', () => {
    // @ts-expect-error title is not a list field
    matching.update(() => ({ title: textList }));
  });

  test('takes a plain array, another list field and a list expression for a list field', () => {
    const tag = tags.where({ id: 1 });
    expectTypeOf(tag.update((t) => ({ labels: ['a'], notes: t.labels }))).toEqualTypeOf(
      tag.update({ labels: ['a'] }),
    );
    expectTypeOf(tag.update(() => ({ labels: textList }))).toEqualTypeOf(
      tag.update({ labels: ['a'] }),
    );
  });
});
