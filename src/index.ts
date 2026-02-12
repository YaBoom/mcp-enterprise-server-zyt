import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { PostgresConnector } from "./connectors/postgres.js";
import { MySQLConnector } from "./connectors/mysql.js";
import { RedisConnector } from "./connectors/redis.js";
import { ExternalAPIConnector } from "./connectors/external-api.js";
import { logger } from "./utils/logger.js";
import { config } from "./utils/config.js";

// 定义可用工具
const TOOLS: Tool[] = [
  {
    name: "query_postgres",
    description: "在PostgreSQL数据库上执行SQL查询。支持SELECT、INSERT、UPDATE、DELETE操作。",
    inputSchema: {
      type: "object",
      properties: {
        sql: {
          type: "string",
          description: "要执行的SQL查询语句"
        },
        params: {
          type: "array",
          description: "SQL参数（可选）",
          items: { type: "string" }
        }
      },
      required: ["sql"]
    }
  },
  {
    name: "query_mysql",
    description: "在MySQL数据库上执行SQL查询。支持所有标准SQL操作。",
    inputSchema: {
      type: "object",
      properties: {
        sql: {
          type: "string",
          description: "要执行的SQL查询语句"
        },
        params: {
          type: "array",
          description: "SQL参数（可选）",
          items: { type: "string" }
        }
      },
      required: ["sql"]
    }
  },
  {
    name: "query_redis",
    description: "执行Redis命令。支持所有Redis数据结构和命令。",
    inputSchema: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "Redis命令名称（如GET、SET、HGET、LPUSH等）"
        },
        args: {
          type: "array",
          description: "命令参数",
          items: { type: "string" }
        }
      },
      required: ["command"]
    }
  },
  {
    name: "call_external_api",
    description: "调用外部REST API。支持GET、POST、PUT、DELETE等HTTP方法。",
    inputSchema: {
      type: "object",
      properties: {
        endpoint: {
          type: "string",
          description: "API端点路径（如 /users/123）"
        },
        method: {
          type: "string",
          description: "HTTP方法",
          enum: ["GET", "POST", "PUT", "DELETE", "PATCH"]
        },
        body: {
          type: "object",
          description: "请求体（用于POST/PUT/PATCH）"
        },
        headers: {
          type: "object",
          description: "额外请求头"
        }
      },
      required: ["endpoint", "method"]
    }
  },
  {
    name: "multi_source_query",
    description: "跨多个数据源执行联合查询。可以同时查询PostgreSQL、MySQL、Redis和外部API。",
    inputSchema: {
      type: "object",
      properties: {
        queries: {
          type: "array",
          description: "查询列表",
          items: {
            type: "object",
            properties: {
              source: {
                type: "string",
                enum: ["postgres", "mysql", "redis", "external_api"],
                description: "数据源类型"
              },
              query: {
                type: "object",
                description: "查询参数（根据数据源类型不同而不同）"
              }
            },
            required: ["source", "query"]
          }
        },
        mergeStrategy: {
          type: "string",
          enum: ["parallel", "sequential"],
          description: "查询执行策略",
          default: "parallel"
        }
      },
      required: ["queries"]
    }
  }
];

class MCPEnterpriseServer {
  private server: Server;
  private postgres: PostgresConnector;
  private mysql: MySQLConnector;
  private redis: RedisConnector;
  private externalAPI: ExternalAPIConnector;

  constructor() {
    this.server = new Server(
      {
        name: config.serverName,
        version: config.serverVersion,
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    // 初始化连接器
    this.postgres = new PostgresConnector(config.postgresUrl);
    this.mysql = new MySQLConnector(config.mysqlUrl);
    this.redis = new RedisConnector(config.redisUrl);
    this.externalAPI = new ExternalAPIConnector(
      config.externalApiBaseUrl,
      config.externalApiKey
    );

    this.setupHandlers();
    
    // 错误处理
    this.server.onerror = (error) => {
      logger.error("MCP服务器错误:", error);
    };

    process.on("SIGINT", async () => {
      await this.shutdown();
      process.exit(0);
    });
  }

  private setupHandlers(): void {
    // 列出可用工具
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      logger.info("列出可用工具");
      return { tools: TOOLS };
    });

    // 处理工具调用
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;
      logger.info(`执行工具: ${name}`, { args });

      try {
        const startTime = Date.now();
        let result: any;

        switch (name) {
          case "query_postgres":
            result = await this.postgres.query(args.sql as string, args.params as string[]);
            break;

          case "query_mysql":
            result = await this.mysql.query(args.sql as string, args.params as string[]);
            break;

          case "query_redis":
            result = await this.redis.execute(
              args.command as string,
              ...(args.args as string[] || [])
            );
            break;

          case "call_external_api":
            result = await this.externalAPI.request(
              args.method as string,
              args.endpoint as string,
              args.body,
              args.headers as Record<string, string>
            );
            break;

          case "multi_source_query":
            result = await this.executeMultiSourceQuery(
              args.queries as any[],
              args.mergeStrategy as "parallel" | "sequential"
            );
            break;

          default:
            throw new Error(`未知工具: ${name}`);
        }

        const duration = Date.now() - startTime;
        logger.info(`工具执行完成: ${name}`, { duration: `${duration}ms` });

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      } catch (error) {
        logger.error(`工具执行失败: ${name}`, error);
        return {
          content: [
            {
              type: "text",
              text: `错误: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    });
  }

  private async executeMultiSourceQuery(
    queries: Array<{ source: string; query: any }>,
    strategy: "parallel" | "sequential" = "parallel"
  ): Promise<any> {
    const executeQuery = async (item: { source: string; query: any }) => {
      const startTime = Date.now();
      let result: any;

      switch (item.source) {
        case "postgres":
          result = await this.postgres.query(item.query.sql, item.query.params);
          break;
        case "mysql":
          result = await this.mysql.query(item.query.sql, item.query.params);
          break;
        case "redis":
          result = await this.redis.execute(item.query.command, ...item.query.args);
          break;
        case "external_api":
          result = await this.externalAPI.request(
            item.query.method,
            item.query.endpoint,
            item.query.body,
            item.query.headers
          );
          break;
        default:
          throw new Error(`未知数据源: ${item.source}`);
      }

      return {
        source: item.source,
        duration: Date.now() - startTime,
        result,
      };
    };

    if (strategy === "parallel") {
      const results = await Promise.allSettled(queries.map(executeQuery));
      return results.map((r, i) => ({
        index: i,
        ...(r.status === "fulfilled"
          ? r.value
          : { error: r.reason?.message || String(r.reason) }),
      }));
    } else {
      const results = [];
      for (let i = 0; i < queries.length; i++) {
        try {
          const result = await executeQuery(queries[i]);
          results.push({ index: i, ...result });
        } catch (error) {
          results.push({
            index: i,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return results;
    }
  }

  async start(): Promise<void> {
    // 初始化所有连接
    logger.info("初始化数据库连接...");
    await Promise.all([
      this.postgres.connect().catch(e => logger.warn("PostgreSQL连接失败:", e.message)),
      this.mysql.connect().catch(e => logger.warn("MySQL连接失败:", e.message)),
      this.redis.connect().catch(e => logger.warn("Redis连接失败:", e.message)),
    ]);

    const transport = new StdioServerTransport();
    logger.info("MCP企业级数据服务器启动中...");
    await this.server.connect(transport);
    logger.info("服务器已就绪，等待连接...");
  }

  async shutdown(): Promise<void> {
    logger.info("正在关闭服务器...");
    await Promise.all([
      this.postgres.disconnect(),
      this.mysql.disconnect(),
      this.redis.disconnect(),
    ]);
    await this.server.close();
    logger.info("服务器已关闭");
  }
}

// 启动服务器
const server = new MCPEnterpriseServer();
server.start().catch((error) => {
  logger.error("启动失败:", error);
  process.exit(1);
});
