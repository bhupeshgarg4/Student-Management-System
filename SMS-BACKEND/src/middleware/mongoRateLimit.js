const mongoose = require("mongoose");
const crypto = require("crypto");

const requestLimitSchema = new mongoose.Schema({
  _id: { type: String },
  count: { type: Number, required: true },
  resetAt: { type: Date, required: true },
}, { versionKey: false, collection: "request_limits" });
requestLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });
const RequestLimit = mongoose.models.RequestLimit || mongoose.model("RequestLimit", requestLimitSchema);

function createMongoRateLimit({ scope, windowMs, limit, message = "Too many requests. Try again later.", skipSuccessfulRequests = false }) {
  return async (req, res, next) => {
    try {
      const key = crypto.createHash("sha256").update(`${scope}:${req.ip || req.socket.remoteAddress || "unknown"}`).digest("hex");
      const now = new Date();
      const resetAt = new Date(now.getTime() + windowMs);
      const record = await RequestLimit.findOneAndUpdate(
        { _id: key },
        [{ $set: {
          count: { $cond: [{ $gt: ["$resetAt", now] }, { $add: [{ $ifNull: ["$count", 0] }, 1] }, 1] },
          resetAt: { $cond: [{ $gt: ["$resetAt", now] }, "$resetAt", resetAt] },
        } }],
        { upsert: true, returnDocument: "after", updatePipeline: true }
      );
      const remaining = Math.max(0, limit - record.count);
      res.setHeader("RateLimit-Limit", String(limit));
      res.setHeader("RateLimit-Remaining", String(remaining));
      res.setHeader("RateLimit-Reset", String(Math.ceil(record.resetAt.getTime() / 1000)));
      if (record.count > limit) {
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil((record.resetAt.getTime() - Date.now()) / 1000))));
        return res.status(429).json({ success: false, message });
      }
      if (skipSuccessfulRequests) {
        res.once("finish", () => {
          if (res.statusCode < 400) {
            RequestLimit.updateOne({ _id: key }, [{ $set: { count: { $max: [0, { $subtract: ["$count", 1] }] } } }], { updatePipeline: true }).catch(() => {});
          }
        });
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

createMongoRateLimit.ensureStoreIndexes = () => RequestLimit.collection.createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 });
module.exports = createMongoRateLimit;
