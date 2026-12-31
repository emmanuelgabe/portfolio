# Database Schema

---

## Table of Contents
1. [Overview](#1-overview)
2. [Schema Diagram](#2-schema-diagram)
3. [Core Entities](#3-core-entities)
4. [Authentication and Security](#4-authentication-and-security)
5. [Content Management](#5-content-management)
6. [Many-to-Many Relationships](#6-many-to-many-relationships)
7. [Indexes and Constraints](#7-indexes-and-constraints)
8. [Migration History](#8-migration-history)

---

## 1. Overview

The portfolio database uses **PostgreSQL** with **Flyway** for version-controlled schema migrations. Designed for scalability, data integrity, and query performance.

**Database Features**:
- Automated timestamps with `CURRENT_TIMESTAMP`
- Cascading deletes for referential integrity
- Check constraints for data validation
- Comprehensive indexing strategy
- UUID-based refresh tokens
- Support for draft/publish workflows

**Migration Tool**: Flyway (V1-V35 migrations applied)

---

## 2. Schema Diagram

### Entity Relationships

```
users ──┬── 1:N ── refresh_tokens
        ├── 1:N ── cvs
        ├── 1:N ── articles
        └── 1:N ── audit_logs

projects ──┬── M:N ── tags (via project_tags)
           └── 1:N ── project_images

articles ──┬── M:N ── tags (via article_tags)
           └── 1:N ── article_images

experiences (independent entity)

skills (independent entity)

site_configuration (singleton entity, chatbot_info_url)

audit_logs (audit trail entity)

daily_stats (analytics entity)

contacts (AI-moderated contact submissions)

health_reports ──── 1:N ── health_proposed_actions
```

---

## 3. Core Entities

### Projects Table

**Purpose**: Portfolio projects with images and metadata

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| title | VARCHAR(100) | NOT NULL | Project title |
| description | TEXT | NOT NULL | Unlimited Markdown description |
| tech_stack | VARCHAR(500) | NOT NULL | Technologies used |
| github_url | VARCHAR(255) | Nullable | GitHub repository URL |
| image_url | VARCHAR(255) | Nullable | Project image (WebP) |
| thumbnail_url | VARCHAR(255) | Nullable | Thumbnail (400x300px) |
| demo_url | VARCHAR(255) | Nullable | Live demo URL |
| featured | BOOLEAN | NOT NULL, DEFAULT false | Homepage featured flag |
| display_order | INTEGER | NOT NULL, DEFAULT 0, CHECK >= 0 | Display order |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Creation timestamp |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Last update timestamp |

**Indexes**:
- `idx_projects_featured` - Filter featured projects
- `idx_projects_title` - Search by title
- `idx_projects_created_at DESC` - Chronological sorting
- `idx_projects_display_order` - Ordered display

---

### Tags Table

**Purpose**: Technology tags for projects and articles

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| name | VARCHAR(50) | NOT NULL, UNIQUE | Tag name |
| color | VARCHAR(7) | NOT NULL, CHECK hex format | Hex color code (#RGB or #RRGGBB) |

**Constraints**:
```sql
CHECK (color ~ '^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$')
```

**Indexes**:
- `idx_tags_name` - Name lookups

---

### Skills Table

**Purpose**: Technical skills with categories and proficiency

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| name | VARCHAR(50) | NOT NULL | Skill name |
| icon | VARCHAR(50) | NOT NULL | Bootstrap Icons class name |
| color | VARCHAR(7) | NOT NULL, CHECK hex | Hex color code |
| category | VARCHAR(20) | NOT NULL, CHECK enum | FRONTEND, BACKEND, DATABASE, DEVOPS, TOOLS |
| display_order | INTEGER | NOT NULL, DEFAULT 0, CHECK >= 0 | Display order |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Creation timestamp |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Last update timestamp |

**Constraints**:
```sql
CHECK (category IN ('FRONTEND', 'BACKEND', 'DATABASE', 'DEVOPS', 'TOOLS'))
CHECK (display_order >= 0)
```

**Indexes**:
- `idx_skills_display_order` - Ordered display
- `idx_skills_category` - Filter by category
- `idx_skills_name` - Name lookups

---

### Experiences Table

**Purpose**: Professional, educational, certification, and volunteering experiences

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| company | VARCHAR(200) | Nullable | Company or institution name |
| role | VARCHAR(200) | Nullable | Job title, degree, or certification |
| start_date | DATE | Nullable | Experience start date |
| end_date | DATE | Nullable | End date (NULL = ongoing) |
| description | TEXT | NOT NULL | Detailed Markdown description |
| type | VARCHAR(50) | Nullable, CHECK enum | WORK, STAGE, EDUCATION, CERTIFICATION, VOLUNTEERING |
| show_months | BOOLEAN | NOT NULL, DEFAULT true | Display months in dates (vs year only) |
| display_order | INTEGER | NOT NULL, DEFAULT 0, CHECK >= 0 | Manual sorting order |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Creation timestamp |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Last update timestamp |

**Constraints**:
```sql
CHECK (type IN ('WORK', 'STAGE', 'EDUCATION', 'CERTIFICATION', 'VOLUNTEERING'))
CHECK (end_date IS NULL OR end_date >= start_date)
CHECK (display_order >= 0)
```

**Indexes**:
- `idx_experiences_start_date DESC` - Chronological sorting
- `idx_experiences_type` - Filter by type
- `idx_experiences_ongoing WHERE end_date IS NULL` - Ongoing experiences (partial index)
- `idx_experiences_display_order` - Ordered display

---

## 4. Authentication and Security

### Users Table

**Purpose**: Authenticated users with role-based access control

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| username | VARCHAR(50) | NOT NULL, UNIQUE, CHECK >= 3 chars | Username |
| email | VARCHAR(100) | NOT NULL, UNIQUE, CHECK email format | Email address |
| password | VARCHAR(255) | NOT NULL | BCrypt hashed password |
| role | VARCHAR(20) | NOT NULL, DEFAULT 'ROLE_GUEST' | ROLE_ADMIN or ROLE_GUEST |
| enabled | BOOLEAN | NOT NULL, DEFAULT true | Account status |
| account_non_expired | BOOLEAN | NOT NULL, DEFAULT true | Account expiration |
| account_non_locked | BOOLEAN | NOT NULL, DEFAULT true | Account lock status |
| credentials_non_expired | BOOLEAN | NOT NULL, DEFAULT true | Password expiration |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Creation timestamp |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Last update timestamp |

**Constraints**:
```sql
CHECK (role IN ('ROLE_ADMIN', 'ROLE_GUEST'))
CHECK (char_length(username) >= 3)
CHECK (email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
```

**Indexes**:
- `idx_users_username` - Login lookups
- `idx_users_email` - Email lookups
- `idx_users_role` - Role filtering
- `idx_users_enabled` - Active users

**Seed Data**: Default admin user (username: `admin`, password: `Admin123!`)

---

### Refresh Tokens Table

**Purpose**: JWT refresh tokens for secure token rotation

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| token | VARCHAR(255) | NOT NULL, UNIQUE | UUID refresh token |
| user_id | BIGINT | NOT NULL, FK → users(id) CASCADE | Token owner |
| expiry_date | TIMESTAMP | NOT NULL | Token expiration |
| revoked | BOOLEAN | NOT NULL, DEFAULT false | Revocation flag |
| family_id | UUID | NOT NULL, DEFAULT gen_random_uuid() | Shared by all tokens of the same login |
| rotated_at | TIMESTAMP | - | When the token was replaced, NULL if it never was |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Creation timestamp |

**Indexes**:
- `idx_refresh_tokens_token` - Token lookups
- `idx_refresh_tokens_user_id` - User's tokens
- `idx_refresh_tokens_expiry_date` - Expiration checks
- `idx_refresh_tokens_revoked` - Active tokens
- `idx_refresh_tokens_family_id` - Tokens of a login

---

### CVs Table

**Purpose**: Version-controlled CV uploads

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| user_id | BIGINT | NOT NULL, FK → users(id) CASCADE | CV owner |
| file_name | VARCHAR(255) | NOT NULL | Stored filename |
| original_file_name | VARCHAR(255) | NOT NULL | Original upload name |
| file_url | VARCHAR(255) | NOT NULL | CV file URL |
| file_size | BIGINT | NOT NULL | File size in bytes |
| uploaded_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Upload timestamp |
| current | BOOLEAN | NOT NULL, DEFAULT false | Current CV flag |

**Constraints**:
```sql
UNIQUE INDEX idx_cvs_user_current ON cvs(user_id) WHERE current = true
-- Ensures only ONE current CV per user
```

**Indexes**:
- `idx_cvs_user_id` - User's CVs
- `idx_cvs_current` - Current CVs
- `idx_cvs_user_current` - Unique current CV per user (partial)

---

### Audit Logs Table

**Purpose**: Comprehensive audit trail for administrative actions

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| action | VARCHAR(50) | NOT NULL | Action type (CREATE, UPDATE, DELETE, PUBLISH, LOGIN) |
| entity_type | VARCHAR(100) | NOT NULL | Entity type (Project, Article, Skill, etc.) |
| entity_id | BIGINT | Nullable | Entity primary key |
| entity_name | VARCHAR(255) | Nullable | Human-readable entity name |
| user_id | BIGINT | FK → users(id) SET NULL | Action performer |
| username | VARCHAR(50) | NOT NULL | Username at time of action |
| user_role | VARCHAR(20) | Nullable | User role at time of action |
| ip_address | VARCHAR(45) | Nullable | Client IP address |
| user_agent | VARCHAR(500) | Nullable | Client user agent |
| old_values | JSONB | Nullable | Previous state (UPDATE/DELETE) |
| new_values | JSONB | Nullable | New state (CREATE/UPDATE) |
| changed_fields | TEXT[] | Nullable | Array of modified field names |
| request_method | VARCHAR(10) | Nullable | HTTP method |
| request_uri | VARCHAR(500) | Nullable | Request URI |
| request_id | VARCHAR(36) | Nullable | UUID for request correlation |
| success | BOOLEAN | NOT NULL, DEFAULT true | Action success indicator |
| error_message | TEXT | Nullable | Error message if failed |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Action timestamp |

**Indexes**:
- `idx_audit_logs_action` - Filter by action type
- `idx_audit_logs_entity` - Entity type and ID lookups
- `idx_audit_logs_user` - User's audit trail
- `idx_audit_logs_username` - Username lookups
- `idx_audit_logs_created_at DESC` - Chronological sorting
- `idx_audit_logs_success` - Filter by success/failure
- `idx_audit_logs_old_values` - GIN index for JSONB queries
- `idx_audit_logs_new_values` - GIN index for JSONB queries

---

### Daily Stats Table

**Purpose**: Aggregated daily statistics for portfolio metrics

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| stats_date | DATE | NOT NULL, UNIQUE | Statistics date |
| total_projects | BIGINT | NOT NULL, DEFAULT 0 | Total projects count |
| total_articles | BIGINT | NOT NULL, DEFAULT 0 | Total articles count |
| published_articles | BIGINT | NOT NULL, DEFAULT 0 | Published articles count |
| draft_articles | BIGINT | NOT NULL, DEFAULT 0 | Draft articles count |
| total_skills | BIGINT | NOT NULL, DEFAULT 0 | Total skills count |
| total_experiences | BIGINT | NOT NULL, DEFAULT 0 | Total experiences count |
| total_tags | BIGINT | NOT NULL, DEFAULT 0 | Total tags count |
| total_project_images | BIGINT | NOT NULL, DEFAULT 0 | Project images count |
| total_article_images | BIGINT | NOT NULL, DEFAULT 0 | Article images count |
| contact_submissions | BIGINT | NOT NULL, DEFAULT 0 | Contact form submissions |
| unique_visitors | BIGINT | NOT NULL, DEFAULT 0 | Unique visitors count |
| audit_events_count | BIGINT | NOT NULL, DEFAULT 0 | Audit events count |
| failed_audit_events | BIGINT | NOT NULL, DEFAULT 0 | Failed audit events |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Record creation timestamp |

**Indexes**:
- `idx_daily_stats_date DESC` - Chronological sorting

---

### Contacts Table

**Purpose**: Contact form submissions with AI moderation results (GDPR retention: 12 months)

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| name | VARCHAR(100) | NOT NULL | Submitter name |
| subject | VARCHAR(200) | NOT NULL | Message subject |
| message | TEXT | NOT NULL | Message content |
| category | VARCHAR(15) | Nullable | AI category: MISSION, QUESTION, FEEDBACK, SPAM, INAPPROPRIATE |
| moderation_verdict | VARCHAR(10) | NOT NULL | AI verdict: APPROVED or REJECTED |
| moderation_reason | TEXT | Nullable | AI justification |
| confidence_score | DOUBLE PRECISION | NOT NULL, DEFAULT 1.0 | AI confidence (0.0 to 1.0) |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Submission timestamp |

**Indexes**:
- `idx_contacts_category` - Filter by category
- `idx_contacts_created_at` - Chronological sorting and retention cleanup
- `idx_contacts_moderation_verdict` - Filter by verdict

**Note**: email address intentionally NOT stored (GDPR compliance).

---

### Health Reports Table

**Purpose**: AI diagnostic cycle reports with severity and anomaly tracking

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| cycle_type | VARCHAR(20) | NOT NULL | SCHEDULED, ON_DEMAND, or PRECHECK_ONLY |
| severity | VARCHAR(15) | NOT NULL | OK, WARNING, CRITICAL, or UNKNOWN |
| summary | TEXT | NOT NULL | LLM-generated diagnostic summary |
| anomalies_json | TEXT | Nullable | JSON array of detected anomalies |
| tool_calls_json | TEXT | Nullable | JSON array of tools invoked during cycle |
| duration_ms | BIGINT | NOT NULL, DEFAULT 0 | Cycle duration in milliseconds |
| created_at | TIMESTAMP | NOT NULL | Immutable timestamp |

**Indexes**:
- `idx_health_reports_created_at DESC` - Chronological sorting
- `idx_health_reports_severity` - Filter by severity

---

### Health Proposed Actions Table

**Purpose**: Agent-proposed remediation actions with approval workflow

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| report_id | BIGINT | NOT NULL, FK -> health_reports(id) CASCADE | Associated report |
| level | VARCHAR(10) | NOT NULL | ORANGE or RED |
| action_type | VARCHAR(40) | NOT NULL | Action identifier |
| params_json | TEXT | Nullable | JSON action parameters |
| justification | TEXT | NOT NULL | LLM reasoning |
| status | VARCHAR(15) | NOT NULL | PENDING, APPROVED, REJECTED, EXECUTED, FAILED, EXPIRED |
| approved_by | VARCHAR(100) | Nullable | Username of approver |
| approved_at | TIMESTAMP | Nullable | Approval timestamp |
| executed_at | TIMESTAMP | Nullable | Execution timestamp |
| rejection_reason | TEXT | Nullable | Reason for rejection |
| result_json | TEXT | Nullable | Execution result JSON |
| expires_at | TIMESTAMP | NOT NULL | Action expiration time |
| created_at | TIMESTAMP | NOT NULL | Immutable timestamp |
| version | BIGINT | NOT NULL, DEFAULT 0 | Optimistic locking version |

**Indexes**:
- `idx_health_proposed_actions_status` - Filter by status
- `idx_health_proposed_actions_report_id` - Actions per report
- `idx_health_proposed_actions_expires_at` - Expiration queries
- `idx_health_proposed_actions_created_at DESC` - Chronological sorting

---

## 5. Content Management

### Articles Table

**Purpose**: Blog articles with Markdown content

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| title | VARCHAR(200) | NOT NULL | Article title |
| slug | VARCHAR(200) | NOT NULL, UNIQUE | URL-friendly identifier |
| content | TEXT | NOT NULL | Markdown source |
| excerpt | VARCHAR(500) | Nullable | Short summary |
| author_id | BIGINT | NOT NULL, FK → users(id) RESTRICT | Article author |
| draft | BOOLEAN | NOT NULL, DEFAULT true | Draft status |
| published_at | TIMESTAMP | Nullable | Publication timestamp |
| reading_time_minutes | INTEGER | Nullable | Estimated reading time |
| display_order | INTEGER | NOT NULL, DEFAULT 0, CHECK >= 0 | Display order |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Creation timestamp |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Last update timestamp |

**Indexes**:
- `idx_articles_slug` - Slug lookups
- `idx_articles_published DESC WHERE draft = false` - Published articles (partial)
- `idx_articles_draft` - Draft filtering
- `idx_articles_author` - Author's articles
- `idx_articles_display_order` - Ordered display

---

### Article Images Table

**Purpose**: Images embedded in articles

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK | Auto-incrementing primary key |
| article_id | BIGINT | NOT NULL, FK → articles(id) CASCADE | Parent article |
| image_url | VARCHAR(255) | NOT NULL | Image URL |
| thumbnail_url | VARCHAR(255) | Nullable | Thumbnail URL |
| uploaded_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Upload timestamp |

**Indexes**:
- `idx_article_images_article` - Article's images

---

### Site Configuration Table

**Purpose**: Centralized site-wide configuration (singleton pattern)

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK, CHECK (id = 1) | Always 1 (singleton) |
| full_name | VARCHAR(100) | NOT NULL | Site owner's name |
| email | VARCHAR(255) | NOT NULL | Contact email |
| hero_title | VARCHAR(200) | NOT NULL | Hero section title |
| hero_description | TEXT | NOT NULL | Hero section description |
| site_title | VARCHAR(100) | NOT NULL | Browser tab title |
| seo_description | VARCHAR(300) | NOT NULL | Meta description |
| profile_image_url | VARCHAR(500) | Nullable | Profile image URL |
| github_url | VARCHAR(500) | NOT NULL | GitHub profile URL |
| linkedin_url | VARCHAR(500) | NOT NULL | LinkedIn profile URL |
| created_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Creation timestamp |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT NOW | Last update timestamp |

**Constraints**:
```sql
CHECK (id = 1)  -- Ensures singleton pattern
```

---

## 6. Many-to-Many Relationships

### Project Tags Junction Table

**Table**: `project_tags`

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| project_id | BIGINT | PK, FK → projects(id) CASCADE | Project reference |
| tag_id | BIGINT | PK, FK → tags(id) CASCADE | Tag reference |

**Composite Primary Key**: `(project_id, tag_id)`

**Indexes**:
- `idx_project_tags_tag_id` - Projects by tag
- `idx_project_tags_project_id` - Tags by project

**Cascade Behavior**: Deleting project or tag removes relationship

---

### Article Tags Junction Table

**Table**: `article_tags`

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| article_id | BIGINT | PK, FK → articles(id) CASCADE | Article reference |
| tag_id | BIGINT | PK, FK → tags(id) CASCADE | Tag reference |

**Composite Primary Key**: `(article_id, tag_id)`

**Indexes**:
- `idx_article_tags_article` - Tags by article
- `idx_article_tags_tag` - Articles by tag

**Cascade Behavior**: Deleting article or tag removes relationship

---

## 7. Indexes and Constraints

### Performance Indexes

**Chronological Sorting**:
```sql
CREATE INDEX idx_projects_created_at ON projects(created_at DESC);
CREATE INDEX idx_experiences_start_date ON experiences(start_date DESC);
CREATE INDEX idx_articles_published ON articles(published_at DESC) WHERE draft = false;
```

**Filtering and Search**:
```sql
CREATE INDEX idx_skills_category ON skills(category);
CREATE INDEX idx_experiences_type ON experiences(type);
CREATE INDEX idx_projects_featured ON projects(featured);
```

**Unique Constraints**:
```sql
ALTER TABLE tags ADD CONSTRAINT uk_tags_name UNIQUE (name);
ALTER TABLE articles ADD CONSTRAINT uk_articles_slug UNIQUE (slug);
ALTER TABLE users ADD CONSTRAINT uk_users_username UNIQUE (username);
ALTER TABLE users ADD CONSTRAINT uk_users_email UNIQUE (email);
```

**Partial Indexes** (PostgreSQL-specific):
```sql
-- Only index ongoing experiences
CREATE INDEX idx_experiences_ongoing ON experiences(end_date) WHERE end_date IS NULL;

-- Only index published articles
CREATE INDEX idx_articles_published ON articles(published_at DESC) WHERE draft = false;

-- Ensure only one current CV per user
CREATE UNIQUE INDEX idx_cvs_user_current ON cvs(user_id) WHERE current = true;
```

---

## 8. Migration History

| Version | Description | Tables Created/Modified |
|---------|-------------|-------------------------|
| V1 | Initial schema | projects, tags, project_tags |
| V2 | Skills management | skills |
| V3 | Authentication | users, refresh_tokens |
| V4 | Skills refactoring | skills (removed level column) |
| V5 | CV management | cvs |
| V6 | Project thumbnails | projects (added thumbnail_url) |
| V7 | Experience timeline | experiences |
| V8 | Blog articles | articles, article_tags, article_images |
| V9 | Article metrics | articles (removed views_count) |
| V19 | Site configuration | site_configuration (replaces hero_section) |
| V20 | Audit logging | audit_logs |
| V21 | Audit index | audit_logs (username lower index) |
| V22 | Image status | project_images (added status column) |
| V23 | Article image status | article_images (added status column) |
| V24 | Daily statistics | daily_stats |
| V25 | Visitor tracking | daily_stats (added unique_visitors) |
| V26 | Display order | projects, articles (added display_order) |
| V27 | Experience months | experiences (added show_months) |
| V28 | Experience enhancements | experiences (display_order, optional fields, STAGE type) |
| V29 | Project details | project_details (created, later removed in V30) |
| V30 | Unlimited project description | project_details (dropped), projects (description -> TEXT) |
| V31 | Contact persistence | contacts (with moderation columns and indexes) |
| V32 | Chatbot configuration | site_configuration (added chatbot_info_url) |
| V33 | Health monitor | health_reports, health_proposed_actions (with indexes and FK) |
| V34 | Refresh token rotation | refresh_tokens (added family_id, rotated_at) |
| V35 | Spring Batch 6 | batch_job_seq renamed to batch_job_instance_seq |

---

## Related Documentation

- [API Overview](../api/README.md) - API documentation
- [Features: Image Processing](../features/image-processing.md) - Image storage
- [Features: Contact Moderation](../features/contact-moderation.md) - Contact persistence
- [Features: Health Monitor](../features/health-monitor.md) - Health monitor entities
- [Security: Authentication](../security/authentication.md) - Auth system
- [Development: Setup](../development/setup.md) - Database setup instructions
