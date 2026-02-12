import pg from "pg";
import { logger } from "../utils/logger.js";

const { Pool } = pg;

export class PostgresConnector {
  private pool: pg.Pool | null = null;
  private connectionString: string;

  constructor(connectionString: string) {
    this.connectionString = connectionString;
  }

  async connect(): Promise<void> {
    if (!this.connectionString) {
      throw new Error("PostgreSQL连接字符串未配置");
    }

    this.pool = new Pool({
      connectionString: this.connectionString,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    // 测试连接
    const client = await this.pool.connect();
    try {
      const result = await client.query("SELECT version()");
      logger.info("PostgreSQL连接成功:", result.rows[0].version.split(" ")[0]);
    } finally {
      client.release();
    }
  }

  async query(sql: string, params?: string[]): Promise<any> {
    if (!this.pool) {
      throw new Error("PostgreSQL未连接");
    }

    const startTime = Date.now();
    try {
      const result = await this.pool.query(sql, params);
      const duration = Date.now() - startTime;
      
      logger.debug(`PostgreSQL查询完成 (${duration}ms):`, { 
        rowCount: result.rowCount,
        command: result.command 
      });

      return {
        rows: result.rows,
        rowCount: result.rowCount,
        command: result.command,
        duration,
      };
    } catch (error) {
      logger.error("PostgreSQL查询失败:", error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      logger.info("PostgreSQL连接已关闭");
    }
  }
}
