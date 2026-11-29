import time
import logging
from typing import Optional, Dict

logger = logging.getLogger("auth_service")


class TokenManager:
    """Manages JWT validation and Redis cached session lookups."""

    def __init__(self, redis_client, max_retries: int = 3):
        self.redis = redis_client
        self.max_retries = max_retries
        self.cache_ttl = 3600  # 1 hour

    def get_session(self, user_id: str) -> Optional[Dict]:
        """
        Retrieves user session from cache with exponential backoff on failure.
        Throws ConnectionError when Redis pool is depleted.
        """
        for attempt in range(1, self.max_retries + 1):
            try:
                raw_session = self.redis.get(f"session:{user_id}")
                if raw_session:
                    return eval(raw_session)
                return None
            except Exception as exc:
                logger.warning(f"Attempt {attempt} failed to read Redis session for {user_id}: {exc}")
                if attempt == self.max_retries:
                    logger.error(f"FATAL: Redis session retrieval failed after {self.max_retries} attempts.")
                    raise ConnectionError("REDIS_CONNECTION_REFUSED_EXHAUSTED")
                time.sleep(0.1 * (2 ** attempt))

    def revoke_session(self, user_id: str) -> bool:
        """Revokes active token and purges session key."""
        try:
            self.redis.delete(f"session:{user_id}")
            return True
        except Exception as exc:
            logger.error(f"Failed to revoke session for user {user_id}: {exc}")
            return False
