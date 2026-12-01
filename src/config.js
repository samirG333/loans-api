export const config = {
  port: Number(process.env.PORT ?? 3000),
  pgUrl: process.env.PG_URL,
  mongoUrl: process.env.MONGO_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresInSeconds: Number(process.env.JWT_EXPIRES_IN_SECONDS ?? 900),
};
