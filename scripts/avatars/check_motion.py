"""Measure apparent hand stretch in the encoded clips over all 18 releases."""
import json
from pathlib import Path

import cv2 as cv
import numpy as np


def check(path, pose):
    cap = cv.VideoCapture(str(path))
    wrist, tip = (np.float32(pose[key]) for key in ('wrist', 'tip'))
    direction = tip - wrist
    changes = []
    try:
        for index in range(360):
            ok, frame = cap.read()
            if not ok:
                raise ValueError(f'{path} missing frame {index}')
            gray = cv.cvtColor(frame, cv.COLOR_BGR2GRAY)
            if index % 20 == 10:
                # Start fresh at each contact. Exclude the wrist crease,
                # background and silhouette so the face cannot drive the track.
                mask = np.zeros_like(gray)
                cv.fillPoly(mask, [np.int32(pose['outline'])], 255)
                mask = cv.erode(mask, np.ones((13, 13), np.uint8))
                y, x = np.indices(gray.shape)
                along = ((x-wrist[0])*direction[0] + (y-wrist[1])*direction[1]) / (direction @ direction)
                mask[(along < .18) | (along > .97)] = 0
                initial = cv.goodFeaturesToTrack(gray, 120, .002, 7, mask=mask, blockSize=5)
                if initial is None:
                    raise ValueError(f'{path} no hand features at frame {index}')
                initial = initial.reshape(-1, 2)
                points = initial
                valid = np.ones(len(points), bool)
            if index % 20 > 10:
                points, status, error = cv.calcOpticalFlowPyrLK(
                    previous, gray, points, None, winSize=(17, 17), maxLevel=1)
                valid &= (status.ravel() == 1) & (error.ravel() < 12)
                if index % 20 == 19:
                    # Rigid motion preserves long distances across the hand.
                    before = np.linalg.norm(initial[:, None]-initial[None, :], axis=2)
                    use = (before > np.linalg.norm(direction)*.45) & valid[:, None] & valid[None, :]
                    if use.sum() <= 6:
                        raise ValueError(f'{path} insufficient tracks at {index}')
                    after = np.linalg.norm(points[:, None]-points[None, :], axis=2)
                    changes.append(np.median(abs(1-after[use]/before[use]))*100)
            previous = gray
    finally:
        cap.release()
    return np.median(changes)


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    poses = json.loads((root/'scripts/avatars/maya/poses.json').read_text())
    for name, pose in poses.items():
        result = check(root/'public/avatars/maya/videos'/f'{name}.mp4', pose)
        print(f'{name} median change in tracked distances {result:.2f}%')
