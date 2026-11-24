export const config = {
  port: Number(process.env.PORT ?? 3000),
  pgUrl: process.env.PG_URL,
  mongoUrl: process.env.MONGO_URL,
};