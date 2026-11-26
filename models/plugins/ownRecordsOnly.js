/**
 * The `hellotasks` database is shared with HelloDeploy, which writes its own
 * documents into the `users` and `projects` collections. Those documents have
 * a different shape and crash HelloTasks views.
 *
 * This plugin adds a marker condition to every query, so HelloTasks only ever
 * reads, updates or deletes documents it created. `marker` is a filter that
 * every HelloTasks document matches and no foreign document does, e.g.
 * `{ fullName: { $exists: true } }`.
 */
const QUERY_HOOKS = [
  'countDocuments', 'deleteMany', 'deleteOne', 'distinct', 'find', 'findOne',
  'findOneAndDelete', 'findOneAndReplace', 'findOneAndUpdate', 'replaceOne',
  'updateMany', 'updateOne'
];

function ownRecordsOnly(schema, { marker }) {
  if (!marker || typeof marker !== 'object') throw new Error('ownRecordsOnly: marker filter is required');

  schema.pre(QUERY_HOOKS, function addMarker() {
    // $and merges safely with any condition the caller already set on the same path.
    this.and([marker]);
  });

  schema.pre('aggregate', function addMarkerStage() {
    this.pipeline().unshift({ $match: marker });
  });
}

module.exports = ownRecordsOnly;
