// One shared connection pool. Every request borrows a connection and gives it back,
// so we do not open a new database connection for each request.
const { Pool } = require("pg");

const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL || "postgresql://campusfix:campusfix@localhost:5432/campusfix",
});

module.exports = { pool };
