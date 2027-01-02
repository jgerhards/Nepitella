from django.conf import settings
from django.core.wsgi import get_wsgi_application

from book.deployment import proxy_boundary

application = get_wsgi_application()
if settings.DEPLOYMENT:
    application = proxy_boundary(application, settings.DEPLOYMENT["host"])
