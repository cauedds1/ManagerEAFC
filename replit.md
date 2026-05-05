# FC Career Manager

A full-stack web application for managing football career mode progress, inspired by EA Sports FC, allowing users to track careers, manage squads, organize seasons, and generate AI-powered news content.

## Run & Operate

- **Frontend Dev Server**: `pnpm --filter @workspace/fc-career-manager run dev` (port 5000)
- **Backend API**: `PORT=8080 NODE_ENV=development node ... dist/index.mjs` (port 8080)
- **Mobile Expo Bundler**: `pnpm --filter @workspace/fc-career-manager-mobile run start -- --port 8099` (port 8099)
- **Post-merge setup**: `scripts/post-merge.sh` (installs dependencies and pushes DB schema)
- **Environment Variables**:
    - `AI_INTEGRATIONS_OPENAI_BASE_URL` (Auto-provisioned)
    - `AI_INTEGRATIONS_OPENAI_API_KEY` (Auto-provisioned)
    - `API_FOOTBALL_KEY`
    - `PUBLIC_OBJECT_SEARCH_PATHS`
    - `PRIVATE_OBJECT_DIR`
    - `JWT_SECRET`
    - `LEMONSQUEEZY_API_KEY`, `LEMONSQUEEZY_WEBHOOK_SECRET`, `LEMONSQUEEZY_STORE_ID`, `LEMONSQUEEZY_PRO_VARIANT_ID`, `LEMONSQUEEZY_ULTRA_VARIANT_ID` (for Lemon Squeezy integration)

## Stack

- **Frontend**: React 19, Vite 7, Tailwind CSS 4, TanStack Query, Framer Motion, Shadcn UI, vite-plugin-pwa
- **Mobile**: Expo SDK 53, React Native 0.79, expo-router 5, TanStack Query, expo-secure-store
- **Backend**: Express.js 5, Node.js, TypeScript
- **Database**: PostgreSQL, Drizzle ORM
- **AI**: OpenAI (via Replit AI Integrations)
- **Object Storage**: Replit Object Storage
- **Monorepo**: pnpm workspaces

## Where things live

- **Frontend App**: `artifacts/fc-career-manager/`
- **Backend API**: `artifacts/api-server/`
- **Mobile App**: `artifacts/fc-career-manager-mobile/`
- **DB Schema**: `lib/db/schema.ts`
- **API Specification**: `lib/api-spec/openapi.yaml` (orval codegen config: `lib/api-spec/orval.config.ts`)
- **OpenAPI Client Generation**: `lib/api-spec/`
- **React Query Hooks (generated)**: `lib/api-client-react/`
- **Zod Schemas (generated)**: `lib/api-zod/`
- **OpenAI Integrations**: `lib/integrations-openai-ai-server/` (server), `lib/integrations-openai-ai-react/` (React)
- **Drizzle Kit config**: `drizzle.config.ts`

## Architecture decisions

- **Immutable Match Records**: Once registered, match details (formation, player snapshots) are frozen to preserve historical accuracy, decoupling past game states from current squad changes.
- **In-memory Game Session**: Game-critical data is managed in a server-side in-memory session store (`sessionStore.ts`) to prevent client-side tampering, with async writes to PostgreSQL for persistence.
- **Multi-tenancy via User ID**: Careers are associated with users via a `user_id` column, supporting both private user careers and shared "orphaned" careers.
- **Payment Gateway Flexibility**: Supports both Stripe and Lemon Squeezy, with Stripe webhooks being managed dynamically by the API server to ensure up-to-date secret handling.
- **AI-Driven Career Import**: Leverages OpenAI to parse free-text descriptions of existing careers, seeding new in-app careers with narrative context, board/fan moods, and project details.

## Product

- **Career Tracking**: Users can create and manage multiple football career modes.
- **Squad Management**: Tools for managing player rosters, training, and transfers.
- **Season Organization**: Functionality to track matches, league positions, finances, and injuries throughout a season.
- **AI-Powered News Generation**: Generates contextual news articles and rumors based on in-game events and AI-parsed career backstories.
- **Youth Academy (Base)**: Manage and promote youth players, with automated progression and news generation.
- **Authentication**: JWT-based authentication with email and password.
- **Payment Integration**: Supports Stripe and Lemon Squeezy for subscriptions.
- **Admin Notifications**: Admins can send push notifications to users.

## User preferences

_Populate as you build_

## Gotchas

- **Match Snapshot Immutability**: Always remember that registered matches are immutable historical records. Do not attempt to alter past match data based on current squad changes.
- **Drizzle DB Push**: After schema changes, run `pnpm --filter @workspace/db run push` to update the database schema. Use `push-force` with caution.
- **Stripe Webhook Secret**: If Stripe webhooks fail, check Railway logs for signature errors. The server dynamically manages the webhook secret; prefer removing stale `STRIPE_WEBHOOK_SECRET` environment variables to ensure the DB-managed secret is the source of truth.
- **AI Integration Setup**: Ensure `AI_INTEGRATIONS_OPENAI_BASE_URL` and `AI_INTEGRATIONS_OPENAI_API_KEY` are correctly provisioned by Replit AI Integrations.
- **Player Position Overrides**: Always apply `applyOverridesToPlayers` before invoking `pickBestEleven` to ensure trained positions are respected.

## Pointers

- **Drizzle ORM Documentation**: [https://orm.drizzle.team/docs/overview](https://orm.drizzle.team/docs/overview)
- **OpenAPI Specification**: [https://swagger.io/specification/](https://swagger.io/specification/)
- **Orval Codegen**: [https://orval.dev/docs/getting-started](https://orval.dev/docs/getting-started)
- **TanStack Query (React Query)**: [https://tanstack.com/query/latest](https://tanstack.com/query/latest)
- **Stripe Documentation**: [https://stripe.com/docs](https://stripe.com/docs)
- **Lemon Squeezy Documentation**: [https://docs.lemonsqueezy.com/](https://docs.lemonsqueezy.com/)
- **Expo Documentation**: [https://docs.expo.dev/](https://docs.expo.dev/)
- **Replit AI Integrations**: [https://docs.replit.com/ai/integrations](https://docs.replit.com/ai/integrations)