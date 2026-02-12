import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 加载.env文件
dotenv.config({ path: join(__dirname, "../../.env") });

export const config = {
  // 服务器配置
  serverName: process.env.MCP_SERVER_NAME || "mcp-enterprise-data-server",
  serverVersion: process.env.MCP_SERVER_VERSION || "1.0.0",

  // 数据库连接
  postgresUrl: process.env.DB_POSTGRES_URL || "",
  mysqlUrl: process.env.DB_MYSQL_URL || "",
  redisUrl: process.env.DB_REDIS_URL || "",

  // 外部API配置
  externalApiBaseUrl: process.env.EXTERNAL_API_BASE_URL || "",
  externalApiKey: process.env.EXTERNAL_API_KEY || "",

  // 日志配置
  logLevel: process.env.LOG_LEVEL || "info",
};

// 验证必要配置
export function validateConfig(): void {
  const configs = [
    { name: "PostgreSQL", url: config.postgresUrl },
    { name: "MySQL", url: config.mysqlUrl },
    { name: "Redis", url: config.redisUrl },
  ];

  const enabledConfigs = configs.filter((c) => c.url);
  
  if (enabledConfigs.length === 0) {
    console.warn("警告: 未配置任何数据库连接，服务器将以受限模式运行");
  } else {
    console.log(`已配置数据源: ${enabledConfigs.map((c) => c.name).join(", ")}`);
  }
}

validateConfig();
