### 개발용: 전체 소스 복사 + watch 모드 ###
# Nest 12 도구(@nestjs/schematics)가 Node 22.22 / 24.15 이상을 요구하므로 node:24 사용
FROM node:24 AS development

WORKDIR /minj-janggi

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

COPY . .

EXPOSE 4001
CMD ["yarn", "start:dev"]

### 빌드: 소스를 컴파일해 dist 생성 ###
FROM development AS build

RUN yarn build

### 프로덕션용: 컴파일 결과(dist)와 운영 의존성만 사용 ###
FROM node:24 AS production

ENV NODE_ENV=production
WORKDIR /minj-janggi

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production

COPY --from=build /minj-janggi/dist ./dist

EXPOSE 4001
CMD ["node", "dist/main"]
