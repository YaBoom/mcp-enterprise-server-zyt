import { createClient, RedisClientType } from "redis";
import { logger } from "../utils/logger.js";

export class RedisConnector {
  private client: RedisClientType | null = null;
  private connectionString: string;

  constructor(connectionString: string) {
    this.connectionString = connectionString;
  }

  async connect(): Promise<void> {
    if (!this.connectionString) {
      throw new Error("Redis连接字符串未配置");
    }

    try {
      this.client = createClient({
        url: this.connectionString,
      });

      this.client.on("error", (err) => {
        logger.error("Redis客户端错误:", err);
      });

      await this.client.connect();
      const info = await this.client.info("server");
      const version = info.match(/redis_version:(.+)/)?.[1]?.trim();
      logger.info("Redis连接成功:", version);
    } catch (error) {
      logger.error("Redis连接失败:", error);
      throw error;
    }
  }

  async execute(command: string, ...args: string[]): Promise<any> {
    if (!this.client) {
      throw new Error("Redis未连接");
    }

    const startTime = Date.now();
    try {
      const cmd = command.toLowerCase();
      let result: any;

      // 支持常用Redis命令
      switch (cmd) {
        case "get":
          result = await this.client.get(args[0]);
          break;
        case "set":
          result = await this.client.set(args[0], args[1]);
          break;
        case "del":
          result = await this.client.del(args);
          break;
        case "keys":
          result = await this.client.keys(args[0] || "*");
          break;
        case "hget":
          result = await this.client.hGet(args[0], args[1]);
          break;
        case "hset":
          result = await this.client.hSet(args[0], { [args[1]]: args[2] });
          break;
        case "hgetall":
          result = await this.client.hGetAll(args[0]);
          break;
        case "lpush":
          result = await this.client.lPush(args[0], args.slice(1));
          break;
        case "rpush":
          result = await this.client.rPush(args[0], args.slice(1));
          break;
        case "lrange":
          result = await this.client.lRange(args[0], parseInt(args[1]), parseInt(args[2]));
          break;
        case "expire":
          result = await this.client.expire(args[0], parseInt(args[1]));
          break;
        case "ttl":
          result = await this.client.ttl(args[0]);
          break;
        case "exists":
          result = await this.client.exists(args);
          break;
        case "ping":
          result = await this.client.ping();
          break;
        case "info":
          result = await this.client.info(args[0] || "default");
          break;
        default:
          // 尝试使用通用sendCommand
          result = await (this.client as any).sendCommand([cmd, ...args]);
      }

      const duration = Date.now() - startTime;
      logger.debug(`Redis命令完成 (${duration}ms):`, { command, args });

      return {
        result,
        command,
        duration,
      };
    } catch (error) {
      logger.error("Redis命令失败:", error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.client = null;
      logger.info("Redis连接已关闭");
    }
  }
}
