import winston from "winston";

const { combine, timestamp, json, printf, colorize } = winston.format;

// 开发环境使用彩色输出，生产环境使用JSON
const isDev = process.env.NODE_ENV !== "production";

const consoleFormat = printf(({ level, message, timestamp, ...metadata }) => {
  let msg = `${timestamp} [${level}]: ${message}`;
  if (Object.keys(metadata).length > 0) {
    msg += ` ${JSON.stringify(metadata)}`;
  }
  return msg;
});

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  defaultMeta: { service: "mcp-enterprise-server" },
  transports: [
    new winston.transports.Console({
      format: isDev
        ? combine(colorize(), timestamp(), consoleFormat)
        : combine(timestamp(), json()),
    }),
  ],
});
