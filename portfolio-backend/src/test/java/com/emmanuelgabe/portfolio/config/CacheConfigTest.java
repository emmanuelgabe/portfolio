package com.emmanuelgabe.portfolio.config;

import com.emmanuelgabe.portfolio.dto.ProjectResponse;
import com.emmanuelgabe.portfolio.dto.TagResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.connection.RedisConnectionFactory;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ExtendWith(MockitoExtension.class)
class CacheConfigTest {

    @Mock
    private RedisConnectionFactory connectionFactory;

    // ========== Value Serialization ==========

    @Test
    void should_restoreSameDto_when_valueSerializationCalledWithDto() {
        // Arrange
        ProjectResponse project = buildProject();

        // Act
        Object restored = roundTrip(project);

        // Assert
        assertThat(restored).isInstanceOf(ProjectResponse.class)
                .usingRecursiveComparison().isEqualTo(project);
    }

    @Test
    void should_restoreTypedElements_when_valueSerializationCalledWithImmutableList() {
        // Arrange
        List<ProjectResponse> projects = List.of(buildProject(), buildProject());

        // Act
        Object restored = roundTrip(projects);

        // Assert
        assertThat(restored).isInstanceOf(List.class)
                .usingRecursiveComparison().isEqualTo(projects);
        assertThat((List<?>) restored).hasOnlyElementsOfType(ProjectResponse.class);
    }

    @Test
    void should_restoreEmptyList_when_valueSerializationCalledWithEmptyList() {
        // Act
        Object restored = roundTrip(List.of());

        // Assert
        assertThat((List<?>) restored).isEmpty();
    }

    @Test
    void should_rejectValue_when_deserializationCalledWithTypeOutsideAllowList() {
        // Arrange
        ByteBuffer payload = ByteBuffer.wrap(
                "{\"@class\":\"javax.swing.JLabel\"}".getBytes(StandardCharsets.UTF_8));

        // Act & Assert
        assertThatThrownBy(() -> projectsCache().getValueSerializationPair().read(payload))
                .hasMessageContaining("javax.swing.JLabel");
    }

    // ========== Key Prefix ==========

    @Test
    void should_useVersionedPrefix_when_keyPrefixCalledWithCacheName() {
        // Act
        String prefix = projectsCache().getKeyPrefixFor("projects");

        // Assert
        assertThat(prefix).isEqualTo("portfolio:v2:projects::");
    }

    // ========== Helpers ==========

    private Object roundTrip(Object value) {
        var pair = projectsCache().getValueSerializationPair();
        return pair.read(pair.write(value));
    }

    private RedisCacheConfiguration projectsCache() {
        var cacheManager = new CacheConfig().cacheManager(connectionFactory);
        cacheManager.afterPropertiesSet();
        return cacheManager.getCacheConfigurations().get("projects");
    }

    private ProjectResponse buildProject() {
        TagResponse tag = new TagResponse();
        tag.setId(2L);
        tag.setName("Java");

        ProjectResponse project = new ProjectResponse();
        project.setId(1L);
        project.setTitle("Portfolio");
        project.setFeatured(true);
        project.setTags(Set.of(tag));
        project.setCreatedAt(LocalDateTime.of(2026, 12, 31, 10, 30));
        return project;
    }
}
