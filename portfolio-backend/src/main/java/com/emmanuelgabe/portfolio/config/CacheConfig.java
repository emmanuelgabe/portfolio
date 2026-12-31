package com.emmanuelgabe.portfolio.config;

import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.GenericJacksonJsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext;
import org.springframework.data.redis.serializer.StringRedisSerializer;
import tools.jackson.databind.jsontype.BasicPolymorphicTypeValidator;

import java.time.Duration;
import java.util.Map;

@Configuration
@EnableCaching
public class CacheConfig {

    /**
     * Versioned so that values written by an incompatible serializer are never read back.
     * Change the version whenever the serialization format of cached values changes.
     */
    static final String CACHE_KEY_PREFIX = "portfolio:v2:";

    @Bean
    public RedisCacheManager cacheManager(RedisConnectionFactory connectionFactory) {
        // Type information is stored with every value so that cached DTOs and immutable lists
        // can be read back. Only the types listed here may be instantiated from the cache.
        GenericJacksonJsonRedisSerializer jsonSerializer = GenericJacksonJsonRedisSerializer.builder()
                .enableDefaultTyping(BasicPolymorphicTypeValidator.builder()
                        .allowIfSubTypeIsArray()
                        .allowIfSubType("com.emmanuelgabe.portfolio.dto.")
                        .allowIfSubType("com.emmanuelgabe.portfolio.entity.")
                        .allowIfSubType("java.util.")
                        .allowIfSubType("java.time.")
                        .allowIfSubType("java.lang.")
                        .allowIfSubType("[L")  // Allow array types
                        .build())
                // Without a declared root type, final classes such as immutable lists are written
                // without type information and cannot be deserialized.
                .writer((mapper, source) -> mapper.writerFor(Object.class).writeValueAsBytes(source))
                .build();

        RedisCacheConfiguration defaultConfig = RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(Duration.ofHours(1))
                .disableCachingNullValues()  // Prevent null pollution in cache
                .serializeKeysWith(RedisSerializationContext.SerializationPair
                        .fromSerializer(new StringRedisSerializer()))
                .serializeValuesWith(RedisSerializationContext.SerializationPair
                        .fromSerializer(jsonSerializer))
                .prefixCacheNameWith(CACHE_KEY_PREFIX);

        Map<String, RedisCacheConfiguration> cacheConfigs = Map.of(
                "siteConfig", defaultConfig.entryTtl(Duration.ofHours(6)),
                "skills", defaultConfig.entryTtl(Duration.ofHours(4)),
                "projects", defaultConfig.entryTtl(Duration.ofHours(2)),
                "experiences", defaultConfig.entryTtl(Duration.ofHours(4)),
                "tags", defaultConfig.entryTtl(Duration.ofHours(4))
        );

        return RedisCacheManager.builder(connectionFactory)
                .cacheDefaults(defaultConfig)
                .withInitialCacheConfigurations(cacheConfigs)
                .enableStatistics()
                .build();
    }
}
