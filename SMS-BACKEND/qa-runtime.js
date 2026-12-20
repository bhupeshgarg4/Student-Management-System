require("dotenv").config();

function configureQaRuntime() {
  if (process.env.QA_SETUP_APPROVED !== "YES") {
    throw new Error("Set QA_SETUP_APPROVED=YES to run against the isolated QA database.");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("The isolated QA runtime cannot run with NODE_ENV=production.");
  }

  const dbName = (process.env.QA_DB_NAME || "").trim();
  if (!/^[A-Za-z0-9_-]{3,63}$/.test(dbName)) {
    throw new Error("Set QA_DB_NAME to a separate database name (letters, numbers, _ and - only).");
  }

  const source = (process.env.MONGO_URI || "").trim();
  if (!source) throw new Error("MONGO_URI is required.");
  const uri = new URL(source);
  if (!/^mongodb(?:\+srv)?:$/.test(uri.protocol)) throw new Error("MONGO_URI must be a MongoDB URI.");

  const currentDb = decodeURIComponent(uri.pathname.replace(/^\/+/, "").split("/")[0] || "");
  if (currentDb && currentDb.toLowerCase() === dbName.toLowerCase()) {
    throw new Error("QA_DB_NAME must differ from the database already configured in MONGO_URI.");
  }

  uri.pathname = `/${dbName}`;
  process.env.MONGO_URI = uri.toString();
  return { dbName };
}

module.exports = { configureQaRuntime };
