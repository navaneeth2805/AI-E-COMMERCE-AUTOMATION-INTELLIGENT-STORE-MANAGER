CREATE TABLE organizations(id TEXT PRIMARY KEY, name TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE organization_members(org_id TEXT REFERENCES organizations, user_id TEXT REFERENCES users, role TEXT CHECK(role IN ('Owner','Administrator','Manager','Staff','Viewer')), PRIMARY KEY(org_id,user_id));
CREATE TABLE sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users, org_id TEXT NOT NULL REFERENCES organizations, expires INTEGER NOT NULL, FOREIGN KEY(org_id,user_id) REFERENCES organization_members(org_id,user_id));
