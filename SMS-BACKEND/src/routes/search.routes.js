const router = require("express").Router();
const { protect } = require("../middleware/auth");
const { search } = require("../controllers/search.controller");

router.get("/", protect, search);

module.exports = router;
