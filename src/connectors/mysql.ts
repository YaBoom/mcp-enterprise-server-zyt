import mysql from "mysql2/promise";
import { logger } from "../utils/logger.js";

export class MySQLConnector {
  private connection: mysql.Connection | null = null;
  private connectionString: string;

  constructor(connectionString: string) {
    this.connectionString = connectionString;
  }

  async connect(): Promise<void> {
    if (!this.connectionString) {
      throw new Error("MySQL连接字符串未配置");
    }

    try {
      this.connection = await mysql.createConnection(this.connectionString);
      const [result] = await this.connection.execute("SELECT VERSION() as version");
      const version = (result as any[])[0]?.version;
      logger.info("MySQL连接成功:", version);
    } catch (error) {
      logger.error("MySQL连接失败:", error);
      throw error;
    }
  }

  async query(sql: string, params?: string[]): Promise<any> {
    if (!this.connection) {
      throw new Error("MySQL未连接");
    }

    const startTime = Date.now();
    try {
      const [rows, fields] = await this.connection.execute(sql, params);
      const duration = Date.now() - startTime;

      logger.debug(`MySQL查询完成 (${duration}ms):`, {
        rowCount: Array.isArray(rows) ? rows.length : 0,
      });

      return {
        rows,
        fields: fields?.map((f: any) => ({ name: f.name, type: f.type })),
        duration,
        rowCount: Array.isArray(rows) ? rows.length : 0,
      };
    } catch (error) {
      logger.error("MySQL查询失败:", error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.connection) {
      await this.connection.end();
      this.connection = null;
      logger.info("MySQL连接已关闭");
    }
  }
}
