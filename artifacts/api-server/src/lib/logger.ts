import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
    "password",
    "connectionString",
    "DATABASE_URL",
    "*.password",
    "*.connectionString",
    "*.DATABASE_URL",
    "err.password",
    "ssl.cert",
    "ssl.key",
    "ssl.ca",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
