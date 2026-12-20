const { configureQaRuntime } = require("./qa-runtime");

configureQaRuntime();
process.env.PORT = process.env.QA_PORT || "5001";
process.env.CLIENT_URL = process.env.QA_CLIENT_URL || "http://localhost:8081";
require("./server");
