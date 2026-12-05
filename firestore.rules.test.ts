/**
 * Security Rules Verification Suite Specification for /projects/{projectId}
 * Validates the 12 adversarial Dirty Dozen payloads against firestore.rules.
 */
export interface SecurityTestCase {
  id: string;
  name: string;
  operation: "get" | "list" | "create" | "update" | "delete";
  auth: { uid: string; email_verified: boolean } | null;
  path: string;
  expected: "PERMISSION_DENIED" | "ALLOWED";
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: "DD-01",
    name: "Unauthenticated single project read",
    operation: "get",
    auth: null,
    path: "/projects/proj_alpha",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-02",
    name: "Unauthenticated project creation",
    operation: "create",
    auth: null,
    path: "/projects/proj_alpha",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-03",
    name: "Unverified email write attempt",
    operation: "create",
    auth: { uid: "alice", email_verified: false },
    path: "/projects/proj_alpha",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-04",
    name: "Identity spoofing ownerId on create",
    operation: "create",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/proj_spoof",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-05",
    name: "Cross-owner project get",
    operation: "get",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/bob_proj",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-06",
    name: "Cross-owner project delete",
    operation: "delete",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/bob_proj",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-07",
    name: "Shadow ghost field injection on update",
    operation: "update",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/alice_proj",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-08",
    name: "Immutable ownerId or createdAt tamper",
    operation: "update",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/alice_proj",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-09",
    name: "Client-forged timestamp on write",
    operation: "create",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/alice_proj_2",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-10",
    name: "Invalid path ID poisoning",
    operation: "create",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/invalid$id!123",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-11",
    name: "Oversized script or >24 mediaItems poisoning",
    operation: "update",
    auth: { uid: "alice", email_verified: true },
    path: "/projects/alice_proj",
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-12",
    name: "Unscoped collection list scrape",
    operation: "list",
    auth: { uid: "alice", email_verified: true },
    path: "/projects",
    expected: "PERMISSION_DENIED",
  },
];
