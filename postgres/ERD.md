# MindQuarry Database ERD

This diagram summarizes the current runtime schema used by MindQuarry.

It focuses on the application tables in `mq_public` plus the Better Auth user identity anchor in `mqauth.user`.

Source of truth:

- `postgres/core_schema.sql`
- `mindquarry/src/lib/db.ts`

```mermaid
erDiagram
    USER {
        string id PK
        string username
        string email
        string role
    }
    PROFILES {
        string user_id PK, FK
        string profile_visibility
        string messaging_privacy
        boolean force_password_reset
    }
    FOLLOWS {
        string follower_id PK, FK
        string following_id PK, FK
    }
    QUARRIES {
        uuid id PK
        string name
        string visibility
        string content_review_mode
    }
    QUARRY_MEMBERS {
        uuid quarry_id PK, FK
        string user_id PK, FK
        string role
    }
    QUERIES {
        uuid id PK
        uuid quarry_id FK
        string user_id FK
        uuid accepted_answer_id FK
        string validation_status
        boolean is_archived
    }
    ANSWERS {
        uuid id PK
        uuid query_id FK
        string user_id FK
        uuid parent_answer_id FK
        string validation_status
    }
    QUERY_SUBSCRIPTIONS {
        uuid query_id PK, FK
        string user_id PK, FK
        string reason
    }
    QUERY_VOTES {
        uuid query_id PK, FK
        string user_id PK, FK
        int value
    }
    ANSWER_VOTES {
        uuid answer_id PK, FK
        string user_id PK, FK
        int value
    }
    TAGS {
        uuid id PK
        uuid quarry_id FK
        string name
        boolean is_default
    }
    QUERY_TAGS {
        uuid query_id PK, FK
        uuid tag_id PK, FK
    }
    NOTIFICATIONS {
        uuid id PK
        string user_id FK
        string actor_user_id FK
        uuid query_id FK
        uuid answer_id FK
        string type
    }
    CONVERSATIONS {
        uuid id PK
        string created_by_id FK
        boolean is_group
        string name
    }
    CONVERSATION_PARTICIPANTS {
        uuid conversation_id PK, FK
        string user_id PK, FK
        string role
    }
    MESSAGES {
        uuid id PK
        uuid conversation_id FK
        string sender_id FK
        boolean is_hidden
    }
    BANS_AND_TIMEOUTS {
        uuid id PK
        string user_id FK
        uuid quarry_id FK
        string issued_by_id FK
        string action_type
        string status
    }
    POSTING_POLICIES {
        uuid id PK
        uuid quarry_id FK
        string user_id FK
        string review_mode
    }
    USER_REPORTS {
        uuid id PK
        uuid quarry_id FK
        uuid conversation_id FK
        string reporter_id FK
        string reported_id FK
        string target_type
        string status
    }
    MOD_ACTIONS {
        uuid id PK
        uuid quarry_id FK
        string moderator_id FK
        string action_type
        uuid target_id
    }

    USER ||--|| PROFILES : has
    USER ||--o{ FOLLOWS : follows
    USER ||--o{ FOLLOWS : is_followed
    USER ||--o{ QUARRY_MEMBERS : joins
    QUARRIES ||--o{ QUARRY_MEMBERS : has
    QUARRIES ||--o{ QUERIES : contains
    USER ||--o{ QUERIES : authors
    QUERIES ||--o{ ANSWERS : has
    USER ||--o{ ANSWERS : authors
    ANSWERS ||--o{ ANSWERS : nests
    QUERIES ||--o{ QUERY_SUBSCRIPTIONS : subscribes
    USER ||--o{ QUERY_SUBSCRIPTIONS : receives
    QUERIES ||--o{ QUERY_VOTES : collects
    USER ||--o{ QUERY_VOTES : casts
    ANSWERS ||--o{ ANSWER_VOTES : collects
    USER ||--o{ ANSWER_VOTES : casts
    QUARRIES ||--o{ TAGS : owns
    QUERIES ||--o{ QUERY_TAGS : links
    TAGS ||--o{ QUERY_TAGS : labels
    USER ||--o{ NOTIFICATIONS : receives
    USER ||--o{ NOTIFICATIONS : triggers
    QUERIES ||--o{ NOTIFICATIONS : relates_to
    ANSWERS ||--o{ NOTIFICATIONS : relates_to
    USER ||--o{ CONVERSATIONS : creates
    CONVERSATIONS ||--o{ CONVERSATION_PARTICIPANTS : includes
    USER ||--o{ CONVERSATION_PARTICIPANTS : participates
    CONVERSATIONS ||--o{ MESSAGES : contains
    USER ||--o{ MESSAGES : sends
    USER ||--o{ BANS_AND_TIMEOUTS : receives
    QUARRIES ||--o{ BANS_AND_TIMEOUTS : scopes
    USER ||--o{ BANS_AND_TIMEOUTS : issues
    QUARRIES ||--o{ POSTING_POLICIES : scopes
    USER ||--o{ POSTING_POLICIES : targets
    QUARRIES ||--o{ USER_REPORTS : scopes
    CONVERSATIONS ||--o{ USER_REPORTS : references
    USER ||--o{ USER_REPORTS : files
    USER ||--o{ USER_REPORTS : reports
    QUARRIES ||--o{ MOD_ACTIONS : scopes
    USER ||--o{ MOD_ACTIONS : performs
```

## Related Docs

- Repository overview: [../README.md](../README.md)
- PostgreSQL setup: [README.md](README.md)
- App database contract: [../mindquarry/src/lib/README.md](../mindquarry/src/lib/README.md)
- Security review: [../sec-readme.md](../sec-readme.md)
