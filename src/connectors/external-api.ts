import axios, { AxiosInstance, AxiosRequestConfig } from "axios";
import { logger } from "../utils/logger.js";

export class ExternalAPIConnector {
  private client: AxiosInstance;
  private baseURL: string;
  private apiKey: string;

  constructor(baseURL: string, apiKey: string) {
    this.baseURL = baseURL;
    this.apiKey = apiKey;

    this.client = axios.create({
      baseURL: this.baseURL,
      timeout: 30000,
      headers: {
        "Content-Type": "application/json",
      },
    });

    // 请求拦截器 - 自动添加认证头
    this.client.interceptors.request.use(
      (config) => {
        if (this.apiKey) {
          config.headers["Authorization"] = `Bearer ${this.apiKey}`;
        }
        return config;
      },
      (error) => {
        return Promise.reject(error);
      }
    );

    // 响应拦截器 - 统一错误处理
    this.client.interceptors.response.use(
      (response) => response,
      (error) => {
        logger.error("外部API请求失败:", {
          url: error.config?.url,
          method: error.config?.method,
          status: error.response?.status,
          message: error.message,
        });
        return Promise.reject(error);
      }
    );
  }

  async request(
    method: string,
    endpoint: string,
    body?: any,
    headers?: Record<string, string>
  ): Promise<any> {
    const startTime = Date.now();
    
    try {
      const config: AxiosRequestConfig = {
        method: method as any,
        url: endpoint,
        headers: headers || {},
        data: body,
      };

      const response = await this.client.request(config);
      const duration = Date.now() - startTime;

      logger.debug(`API请求完成 (${duration}ms):`, {
        method,
        endpoint,
        status: response.status,
      });

      return {
        data: response.data,
        status: response.status,
        headers: response.headers,
        duration,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new Error(
          `API请求失败: ${error.response?.status} ${error.response?.statusText} - ${
            JSON.stringify(error.response?.data)
          }`
        );
      }
      throw error;
    }
  }
}
