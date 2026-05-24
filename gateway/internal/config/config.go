package config

import (
	"os"
	"time"

	"gopkg.in/yaml.v3"
)

type Config struct {
	Redis     RedisConfig     `yaml:"redis"`
	AIService AIServiceConfig `yaml:"ai_service"`
	Server    ServerConfig    `yaml:"server"`
	Services  []Service       `yaml:"services"`
}

type RedisConfig struct {
	Addr string `yaml:"addr"`
}

type AIServiceConfig struct {
	URL             string `yaml:"url"`
	IntervalSeconds int    `yaml:"interval_seconds"`
}

func (a AIServiceConfig) Interval() time.Duration {
	if a.IntervalSeconds <= 0 {
		return 10 * time.Second
	}
	return time.Duration(a.IntervalSeconds) * time.Second
}

type ServerConfig struct {
	Port int `yaml:"port"`
}

type Service struct {
	Name           string          `yaml:"name"`
	PathPrefix     string          `yaml:"path_prefix"`
	Instances      []Instance      `yaml:"instances"`
	CircuitBreaker CircuitBreaker  `yaml:"circuit_breaker"`
	RateLimit      RateLimit       `yaml:"rate_limit"`
	CacheTTL       int             `yaml:"cache_ttl_seconds"`
}

type Instance struct {
	ID     string `yaml:"id"`
	URL    string `yaml:"url"`
	Weight int    `yaml:"weight"`
}

type CircuitBreaker struct {
	FailureThreshold int `yaml:"failure_threshold"`
	SuccessThreshold int `yaml:"success_threshold"`
	TimeoutSeconds   int `yaml:"timeout_seconds"`
}

func (c CircuitBreaker) Timeout() time.Duration {
	return time.Duration(c.TimeoutSeconds) * time.Second
}

type RateLimit struct {
	RPS   int `yaml:"rps"`
	Burst int `yaml:"burst"`
}

func Load(path string) (*Config, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var cfg Config
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		return nil, err
	}
	if cfg.Server.Port == 0 {
		cfg.Server.Port = 8080
	}
	return &cfg, nil
}
