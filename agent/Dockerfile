FROM node:24-alpine
# ping (iputils for IPv6 and -W), mtr for routes.
RUN apk add --no-cache iputils mtr
WORKDIR /agent
COPY server.mjs ntp.mjs ./
CMD ["node", "server.mjs"]
