const { z } = require("zod");
const jwt = require("jsonwebtoken");

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

async function login(req, res) {
  const { username, password } = loginSchema.parse(req.body);
  const envUser = process.env.ADMIN_USER || "admin";
  const envPass = process.env.ADMIN_PASSWORD || "admin123";

  if (username !== envUser || password !== envPass) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const token = jwt.sign(
    { sub: username, role: "admin" },
    process.env.JWT_SECRET || "secret-key",
    {
      expiresIn: "24h",
    },
  );

  res.json({ token });
}

module.exports = { login };
