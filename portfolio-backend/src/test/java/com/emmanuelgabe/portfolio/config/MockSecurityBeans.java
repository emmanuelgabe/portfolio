package com.emmanuelgabe.portfolio.config;

import com.emmanuelgabe.portfolio.metrics.BusinessMetrics;
import com.emmanuelgabe.portfolio.security.JwtAuthenticationFilter;
import com.emmanuelgabe.portfolio.security.JwtTokenProvider;
import com.emmanuelgabe.portfolio.service.AuthRateLimitService;
import com.emmanuelgabe.portfolio.service.ImageService;
import com.emmanuelgabe.portfolio.service.SvgStorageService;
import com.emmanuelgabe.portfolio.service.UploadRateLimitService;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Provides mocked security, storage and metrics beans for {@code @WebMvcTest} tests.
 * <p>
 * Composed annotation because {@code @MockitoBean} is not supported on the fields of a
 * {@code @TestConfiguration} class. To stub or verify one of these mocks, inject it with
 * {@code @Autowired}: declaring it again with {@code @MockitoBean} fails as a duplicate override.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@MockitoBean(types = {
    JwtTokenProvider.class,
    JwtAuthenticationFilter.class,
    UserDetailsService.class,
    PasswordEncoder.class,
    FileStorageProperties.class,
    ImageStorageProperties.class,
    CvStorageProperties.class,
    ImageService.class,
    SvgStorageProperties.class,
    SvgStorageService.class,
    AuthRateLimitService.class,
    UploadRateLimitService.class,
    BusinessMetrics.class
})
public @interface MockSecurityBeans {
}
