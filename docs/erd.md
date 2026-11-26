# Xhare - Entity Relationship Diagram (simplified)

Core entity relationships for the Xhare database (`packages/db/prisma/schema.prisma`).
This diagram is intentionally simplified: it shows the primary content, social, and
trust-and-safety entities and their cardinalities, and omits auxiliary tables such as
`Session`, `OAuthAccount`, `Passkey`, `TwoFactor`, `Block`, `Mute`, `Collection`,
`Mention`, `VideoAsset`, `ModerationAction`, `Appeal`, `CounterNotice`,
`ContentFingerprint`, `GeoRestriction`, `PushSubscription`, and others. See the schema
for full fidelity (enums, indexes, column mappings, and soft-delete columns).

```mermaid
erDiagram
    User ||--o| Profile : "has one"
    User ||--o{ UserRole : "assigned"
    Role ||--o{ UserRole : "grants"
    User ||--o{ Follow : "follows"
    Follow }o--|| User : "follows"
    User ||--o{ Video : "authors"
    Video ||--o| VideoStats : "has"
    User ||--o{ Sound : "creates"
    Sound ||--o{ Video : "used in"
    Video ||--o{ VideoHashtag : "tagged with"
    Hashtag ||--o{ VideoHashtag : "labels"
    User ||--o{ Like : "makes"
    Video ||--o{ Like : "receives"
    User ||--o{ Comment : "writes"
    Video ||--o{ Comment : "receives"
    Comment ||--o{ Comment : "replies to"
    User ||--o{ Save : "saves"
    Video ||--o{ Save : "saved in"
    User ||--o{ Playlist : "owns"
    Playlist ||--o{ PlaylistItem : "contains"
    Video ||--o{ PlaylistItem : "listed in"
    Conversation ||--o{ Message : "contains"
    User ||--o{ Message : "sends"
    User ||--o{ Notification : "receives"
    User ||--o{ LiveStream : "streams"
    User ||--o{ Report : "files"
    Report ||--o{ Strike : "results in"
    User ||--o{ Strike : "receives"
    User ||--o{ CopyrightClaim : "files"
    Video ||--o{ CopyrightClaim : "disputed by"
    User ||--o| Wallet : "owns"
    User ||--o{ AuditLog : "records"
```

## Legend

| Symbol              | Meaning                                        |
| ------------------- | ---------------------------------------------- |
| `||--o|`            | exactly one to zero-or-one                      |
| `||--o{`            | one to zero-or-many                             |
| `}o--||`            | many to one                                     |
| same-entity `||--o{`| self-referencing one-to-many (e.g. replies)      |

> **Simplified note:** this is a high-level view only. Full cardinalities, foreign-key
> actions (`onDelete: Cascade/SetNull`), enums, indexes, and the remaining tables live
> in `packages/db/prisma/schema.prisma`.