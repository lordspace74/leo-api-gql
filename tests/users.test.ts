import { beforeEach, describe, expect, test } from "bun:test";
import { exec, resetDb, seedUser } from "./helpers";

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

describe("queries: role gating", () => {
  beforeEach(resetDb);

  const USERS = `{ users { id email } }`;
  const USER = `query($id: ID!) { user(id: $id) { id email } }`;

  test("users: anonymous -> UNAUTHENTICATED", async () => {
    const r = await exec(USERS);
    expect(r.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  });

  test("users: USER -> FORBIDDEN", async () => {
    const u = await seedUser({ role: "USER" });
    const r = await exec(USERS, { as: u });
    expect(r.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });

  test("users: ADMIN -> returns all", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    await seedUser();
    const r = await exec(USERS, { as: admin });
    expect(r.data.users).toHaveLength(2);
  });

  test("user(id): ADMIN -> record, USER -> FORBIDDEN", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    const target = await seedUser({ email: "target@example.com" });

    const ok = await exec(USER, { as: admin, variables: { id: target.id } });
    expect(ok.data.user.email).toBe("target@example.com");

    const forbidden = await exec(USER, { as: target, variables: { id: target.id } });
    expect(forbidden.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });

  test("user(id): ADMIN, unknown id -> null", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    const r = await exec(USER, { as: admin, variables: { id: ZERO_UUID } });
    expect(r.data.user).toBeNull();
  });
});

describe("updateMe", () => {
  beforeEach(resetDb);

  const UPDATE_ME = `mutation($i: UpdateMeInput!) {
    updateMe(input: $i) {
      __typename
      ... on User { name email }
      ... on EmailAlreadyExistsError { email }
      ... on ValidationError { field }
    }
  }`;

  test("updates own details", async () => {
    const u = await seedUser({ name: "Old" });
    const r = await exec(UPDATE_ME, { as: u, variables: { i: { name: "New" } } });
    expect(r.data.updateMe).toMatchObject({ __typename: "User", name: "New" });
  });

  test("anonymous -> UNAUTHENTICATED", async () => {
    const r = await exec(UPDATE_ME, { variables: { i: { name: "x" } } });
    expect(r.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  });

  test("email taken by another -> EmailAlreadyExistsError", async () => {
    await seedUser({ email: "taken@example.com" });
    const me = await seedUser({ email: "mine@example.com" });
    const r = await exec(UPDATE_ME, { as: me, variables: { i: { email: "taken@example.com" } } });
    expect(r.data.updateMe.__typename).toBe("EmailAlreadyExistsError");
  });

  test("invalid email -> ValidationError", async () => {
    const me = await seedUser();
    const r = await exec(UPDATE_ME, { as: me, variables: { i: { email: "nope" } } });
    expect(r.data.updateMe.__typename).toBe("ValidationError");
  });

  test("cannot change own role: `role` is not part of UpdateMeInput", async () => {
    const me = await seedUser({ role: "USER" });
    const r = await exec(`mutation { updateMe(input: { role: ADMIN }) { __typename } }`, {
      as: me,
    });
    // Rejected at schema validation — the field doesn't exist on the input.
    expect(r.errors?.length).toBeGreaterThan(0);
  });
});

describe("updateUser (admin)", () => {
  beforeEach(resetDb);

  const UPDATE_USER = `mutation($id: ID!, $i: UpdateUserInput!) {
    updateUser(id: $id, input: $i) {
      __typename
      ... on User { role email }
      ... on UserNotFoundError { id }
    }
  }`;

  test("admin updates another user's role", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    const target = await seedUser({ role: "USER" });
    const r = await exec(UPDATE_USER, {
      as: admin,
      variables: { id: target.id, i: { role: "ADMIN" } },
    });
    expect(r.data.updateUser).toMatchObject({ __typename: "User", role: "ADMIN" });
  });

  test("unknown id -> UserNotFoundError", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    const r = await exec(UPDATE_USER, {
      as: admin,
      variables: { id: ZERO_UUID, i: { name: "Ghost" } },
    });
    expect(r.data.updateUser.__typename).toBe("UserNotFoundError");
  });

  test("non-admin -> FORBIDDEN", async () => {
    const user = await seedUser({ role: "USER" });
    const target = await seedUser();
    const r = await exec(UPDATE_USER, { as: user, variables: { id: target.id, i: { name: "x" } } });
    expect(r.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });
});

describe("deleteUser (admin)", () => {
  beforeEach(resetDb);

  const DELETE = `mutation($id: ID!) {
    deleteUser(id: $id) {
      __typename
      ... on DeleteUserSuccess { deletedUser { id email } }
      ... on UserNotFoundError { id }
      ... on CannotDeleteSelfError { code }
    }
  }`;

  test("admin deletes another user and gets the snapshot back", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    const target = await seedUser({ email: "victim@example.com" });
    const r = await exec(DELETE, { as: admin, variables: { id: target.id } });
    expect(r.data.deleteUser.__typename).toBe("DeleteUserSuccess");
    expect(r.data.deleteUser.deletedUser.email).toBe("victim@example.com");
  });

  test("cannot delete self -> CannotDeleteSelfError", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    const r = await exec(DELETE, { as: admin, variables: { id: admin.id } });
    expect(r.data.deleteUser.__typename).toBe("CannotDeleteSelfError");
  });

  test("unknown id -> UserNotFoundError", async () => {
    const admin = await seedUser({ role: "ADMIN" });
    const r = await exec(DELETE, { as: admin, variables: { id: ZERO_UUID } });
    expect(r.data.deleteUser.__typename).toBe("UserNotFoundError");
  });

  test("non-admin -> FORBIDDEN", async () => {
    const user = await seedUser({ role: "USER" });
    const target = await seedUser();
    const r = await exec(DELETE, { as: user, variables: { id: target.id } });
    expect(r.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });
});
