const { AsyncLocalStorage } = require("async_hooks");

/**
 * Who is making the current request. The auth middleware starts it, so any code that runs for the request
 * (including database saves) can find the signed-in person without passing it around.
 *
 * The person is recorded by their EMPLOYEE id. Only logins with no employee record (admin, super admin)
 * are recorded by their login (user) id.
 */
const storage = new AsyncLocalStorage();

const asId = (v) => (v === undefined || v === null ? null : String(v._id || v.id || v));
// Keep the id's own type (ObjectId or string) so it matches the record it points to
const rawId = (v) => (v === undefined || v === null ? null : v._id || v.id || v);

/** The id a signed-in user is recorded under, and which collection it belongs to. */
const actorOf = (user) => {
  if (!user) return { id: null, model: null, userId: null, employeeId: null };
  const userId = asId(user._id || user.id);
  const employeeId = asId(user.employeeId);
  return employeeId
    ? { id: rawId(user.employeeId), model: "Employee", userId, employeeId }
    : { id: rawId(user._id || user.id), model: "User", userId, employeeId: null };
};

/** Every id a person may be recorded under (their employee id and their login id), for matching old and new records. */
const actorIds = (user) => {
  const a = actorOf(user);
  return [a.employeeId, a.userId].filter(Boolean);
};

const runWithUser = (user, fn) => storage.run(actorOf(user), fn);
const currentActor = () => {
  const a = storage.getStore();
  return a && a.id ? a : null;
};

module.exports = { runWithUser, currentActor, actorOf, actorIds };
