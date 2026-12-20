const mongoose = require("mongoose");
const { AsyncLocalStorage } = require("async_hooks");

const tenantContext = new AsyncLocalStorage();
let installed = false;

function installTenantScoping() {
  if (installed) return;
  installed = true;
  mongoose.plugin((schema) => {
    if (!schema.path("school")) return;
    schema.pre("save", function () {
      const schoolId = tenantContext.getStore()?.schoolId;
      if (schoolId) {
        if (this.school && this.school.toString() !== schoolId) throw new Error("Cross-school write blocked.");
        this.school = schoolId;
      }
    });
    schema.pre("insertMany", function (docs) {
      const schoolId = tenantContext.getStore()?.schoolId;
      if (schoolId) {
        for (const doc of docs) {
          if (doc.school && doc.school.toString() !== schoolId) throw new Error("Cross-school write blocked.");
          doc.school = schoolId;
        }
      }
    });
    const scopedOps = ["find", "findOne", "findOneAndUpdate", "findOneAndDelete", "findOneAndReplace", "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany", "countDocuments"];
    schema.pre(scopedOps, function () {
      const schoolId = tenantContext.getStore()?.schoolId;
      if (schoolId) {
        this.where({ school: schoolId });
        const update = this.getUpdate();
        if (Array.isArray(update)) throw new Error("Update pipelines are blocked for tenant-scoped models.");
        if (update) {
          const operators = Object.keys(update).filter((key) => key.startsWith("$"));
          if (operators.length) {
            delete update.school;
            for (const operator of operators) {
              if (update[operator]) delete update[operator].school;
            }
          } else {
            update.school = schoolId;
          }
          this.setUpdate(update);
        }
      }
    });
    schema.pre("aggregate", function () {
      const schoolId = tenantContext.getStore()?.schoolId;
      if (schoolId) this.pipeline().unshift({ $match: { school: schoolId } });
    });
  });
}

module.exports = { tenantContext, installTenantScoping };
