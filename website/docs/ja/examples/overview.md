---
title: "サンプル集の概要"
description: "本番環境に対応したサンプルアプリケーション"
slug: "/ja/docs/examples/overview"
locale: "ja"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# サンプル集 {#examples}

Kysera のパターンを示す、本番環境に対応したサンプルアプリケーションです。

:::info{title="ドキュメントとソースコードの違い"}
このドキュメントでは、プラグインを含む完全な Kysera API を使用した**推奨される本番パターン**を紹介しています。`/examples/` にある実際のサンプルアプリケーションは**簡略化されたデモ**であり、ここで紹介するすべての機能を使用しているとは限りません。本番アプリケーションを構築する際のガイドとしてこのドキュメントをご活用ください。
:::

## 利用可能なサンプル {#available-examples}

### [ブログアプリケーション](/ja/docs/examples/blog-app) {#blog-application}

Kysera のコア機能を示す基礎的なサンプルです。

**機能:**

- Zod バリデーションを備えたリポジトリパターン
- 復元機能付きのソフトデリート（論理削除）
- ページネーション（オフセットおよびカーソル）
- ヘルスチェックの統合
- トランザクション管理

**適している用途:** 基本事項の学習、シンプルな CRUD アプリケーション。

### [EC アプリケーション](/ja/docs/examples/e-commerce) {#e-commerce-application}

本番の EC システム向けの高度なパターンです。

**機能:**

- 複雑な ACID トランザクション
- ロックを用いた在庫管理
- ショッピングカート操作
- 注文ライフサイクル（ステートマシン）
- 在庫数バリデーション

**適している用途:** トランザクションや複雑なビジネスロジックの理解。

### [マルチテナント SaaS](/ja/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

エンタープライズ向けのマルチテナントアーキテクチャパターンです。

**機能:**

- テナント分離（判別カラム）
- 自動テナントフィルタリング
- リクエストスコープのコンテキスト
- テナント間の保護
- テナントごとの監査ログ記録

**適している用途:** SaaS アプリケーション、エンタープライズシステム。

## 学習パス {#learning-path}

1. **ブログアプリから始める** - リポジトリパターン、バリデーション、基本的な CRUD を学ぶ
2. **EC アプリへ進む** - トランザクション、ステートマシン、ロックを理解する
3. **マルチテナントを探求する** - テナント分離、RLS、コンテキスト管理を習得する

## 共通パターン {#common-patterns}

### リポジトリファクトリ {#repository-factory}

すべてのサンプルでは、手書きのリポジトリファクトリパターンを使用しています。

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### トランザクションの使用方法 {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### バリデーション戦略 {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## サンプルの実行 {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
