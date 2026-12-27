import test from 'node:test';
import assert from 'node:assert/strict';
import { getPathForRoute, parseRoute } from './routing';

test('parseRoute resolves core tab routes and defaults unknown paths to today', () => {
  assert.deepEqual(parseRoute('/'), { tab: 'today', courseId: null });
  assert.deepEqual(parseRoute('/courses'), { tab: 'courses', courseId: null });
  assert.deepEqual(parseRoute('/courses/'), { tab: 'courses', courseId: null });
  assert.deepEqual(parseRoute('/progress'), { tab: 'progress', courseId: null });
  assert.deepEqual(parseRoute('/profile'), { tab: 'profile', courseId: null });
  assert.deepEqual(parseRoute('/unknown-path'), { tab: 'today', courseId: null });
});

test('parseRoute extracts and decodes /courses/:courseId', () => {
  assert.deepEqual(parseRoute('/courses/course-dsa-14'), {
    tab: 'courses',
    courseId: 'course-dsa-14',
  });
  assert.deepEqual(parseRoute('/courses/course-dsa-14/'), {
    tab: 'courses',
    courseId: 'course-dsa-14',
  });
  assert.deepEqual(parseRoute('/courses/my%20course'), {
    tab: 'courses',
    courseId: 'my course',
  });
  assert.deepEqual(parseRoute('/courses/a/b'), {
    tab: 'courses',
    courseId: null,
  });
});

test('getPathForRoute builds canonical URL paths', () => {
  assert.equal(getPathForRoute('today'), '/');
  assert.equal(getPathForRoute('courses'), '/courses');
  assert.equal(getPathForRoute('courses', 'course-dsa-14'), '/courses/course-dsa-14');
  assert.equal(getPathForRoute('courses', 'my course'), '/courses/my%20course');
  assert.equal(getPathForRoute('progress'), '/progress');
  assert.equal(getPathForRoute('profile'), '/profile');
});
