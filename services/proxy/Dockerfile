FROM nginx:alpine

# Replaced by local-env.conf and the generated config (the domain's certificate)
RUN rm /etc/nginx/conf.d/default.conf
# nginx.conf only adds the njs module to nginx's own
COPY config/nginx.conf /etc/nginx/nginx.conf
COPY config/local-env.conf /etc/nginx/conf.d/local-env.conf
COPY config/routes.js /etc/nginx/njs/routes.js
